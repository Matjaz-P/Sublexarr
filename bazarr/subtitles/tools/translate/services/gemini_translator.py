# coding=utf-8

import hashlib
import json
from pathlib import Path
import threading
import time
import logging

import srt
import pysubs2
import requests
import unicodedata as ud
from collections import Counter
from typing import List
from app.get_args import args
from utilities.gemini import request_gemini
from subtitles.tools.output import staged_subtitle

from app.config import settings
from sonarr.history import history_log
from radarr.history import history_log_movie
from app.jobs_queue import jobs_queue, JobCanceled
from languages.get_languages import language_from_alpha2, language_from_alpha3
from ..core.translator_utils import add_translator_info, get_description, create_process_result

logger = logging.getLogger(__name__)
DEFAULT_GEMINI_BATCH_SIZE = 300
DEFAULT_GEMINI_KEY_COOLDOWN_SECONDS = 60
_GEMINI_KEY_COOLDOWNS = {}
_GEMINI_KEY_COOLDOWNS_LOCK = threading.Lock()


def test_gemini_connection(model, api_key, timeout):
    try:
        return request_gemini(model, api_key.strip(), [{"index": "0", "content": "Good morning!"}],
                              "Slovenian", timeout=timeout)[0]
    except requests.HTTPError as error:
        if error.response.status_code == 429:
            raise RuntimeError("Gemini quota reached. Check the project's limits in Google AI Studio.") from None
        raise RuntimeError(f"Gemini returned HTTP {error.response.status_code}. Check the model and key.") from None
    except requests.RequestException:
        raise RuntimeError("Could not reach Gemini. Check the network and timeout.") from None


class GeminiTranslatorService:

    def __init__(self, source_srt_file, dest_srt_file, to_lang, media_type, sonarr_series_id, sonarr_episode_id,
                 radarr_id, forced, hi, video_path, from_lang, orig_to_lang, **kwargs):
        self.source_srt_file = source_srt_file
        self.dest_srt_file = dest_srt_file
        self.to_lang = to_lang
        self.media_type = media_type
        self.from_lang = from_lang
        self.video_path = video_path
        self.forced = forced
        self.hi = hi
        self.sonarr_series_id = sonarr_series_id
        self.sonarr_episode_id = sonarr_episode_id
        self.radarr_id = radarr_id
        self.orig_to_lang = orig_to_lang

        self.api_keys = []
        self.current_api_key = None
        self.current_api_index = -1
        self.target_language = None
        self.input_file = None
        self.output_file = None
        self.description = None
        self.model_name = settings.translator.gemini_model
        self.batch_size = DEFAULT_GEMINI_BATCH_SIZE
        self.progress_file = None
        self.current_progress = 0
        self.job_id = None

    def translate(self, job_id):
        self.job_id = job_id

        try:
            logger.info(f"BAZARR is sending subtitle file to Gemini for translation " + self.source_srt_file)

            self.api_keys = self._get_configured_api_keys()
            self.current_api_key = self._select_next_api_key()
            self.target_language = language_from_alpha3(self.to_lang)
            self.output_file = self.dest_srt_file
            self.batch_size = self._get_batch_size()
            self.description = get_description(self.media_type, self.radarr_id, self.sonarr_series_id)

            try:
                self.input_file = self.source_srt_file
                self._translate_with_gemini()
            except JobCanceled:
                raise
            except Exception as e:
                jobs_queue.update_job_progress(job_id=job_id, progress_message=f'Gemini translation error: {str(e)}')
                raise

        except Exception as e:
            logger.error(f'BAZARR encountered an error translating with Gemini: {str(e)}')
            raise

        else:
            message = (f"{language_from_alpha2(self.from_lang)} subtitles translated to "
                       f"{language_from_alpha3(self.to_lang)}.")
            # Standalone output is reviewed before saving and has no manager history row.
            if self.media_type == 'folder':
                return self.dest_srt_file
            result = create_process_result(message, self.video_path, self.orig_to_lang, self.forced, self.hi,
                                           self.dest_srt_file, self.media_type)

            if self.media_type == 'episode':
                history_log(action=6, sonarr_series_id=self.sonarr_series_id, sonarr_episode_id=self.sonarr_episode_id,
                            result=result)
            else:
                history_log_movie(action=6, radarr_id=self.radarr_id, result=result)
                
            return self.dest_srt_file

    def _read_input_srt(self):
        """Read SRT once. Non-SRT text is converted in memory without a second file."""
        source = Path(self.input_file)
        if source.suffix.lower() == ".srt":
            return source.read_text(encoding="utf-8-sig")
        subs = pysubs2.load(str(source), encoding="utf-8-sig")
        subs.events = [cue for cue in subs.get_text_events() if cue.plaintext.strip()]
        return subs.to_string("srt")

    def _check_saved_progress(self, original_text, subtitles):
        """Restore only the validated prefix of the same source, model and language pair."""
        # Folder jobs create new temporary SRT paths on every attempt. Keep the
        # checkpoint tied to the video, source content, model and language pair.
        identity = (['folder', self.video_path] if self.media_type == 'folder'
                    else [self.source_srt_file, self.output_file])
        identity.extend([self.from_lang, self.target_language, self.model_name, original_text])
        digest = hashlib.sha256(json.dumps(identity, ensure_ascii=False).encode()).hexdigest()
        self.progress_file = Path(args.config_dir, "cache", "translations", digest + ".json")
        try:
            prefix = json.loads(self.progress_file.read_text(encoding="utf-8"))
            if (isinstance(prefix, list) and len(prefix) <= len(subtitles)
                    and all(isinstance(text, str) and text.strip() for text in prefix)):
                for sub, content in zip(subtitles, prefix):
                    sub.content = content
                self.current_progress = len(prefix)
        except FileNotFoundError:
            pass
        except (OSError, ValueError):
            logger.warning("Cannot restore Gemini progress. Restarting translation.")

    def _save_progress(self, subtitles):
        try:
            with staged_subtitle(self.progress_file) as temporary:
                prefix = [sub.content for sub in subtitles[:self.current_progress]]
                Path(temporary).write_text(json.dumps(prefix, ensure_ascii=False), encoding="utf-8")
        except OSError:
            logger.warning("Cannot save Gemini progress. Check permissions in the Bazarr cache.")

    def _get_batch_size(self) -> int:
        try:
            batch_size = int(settings.translator.gemini_batch_size)
        except (AttributeError, TypeError, ValueError):
            batch_size = DEFAULT_GEMINI_BATCH_SIZE
        return max(1, batch_size)

    def _get_configured_api_keys(self) -> List[str]:
        keys = []
        seen_keys = set()
        configured_keys = getattr(settings.translator, "gemini_keys", [])

        if not isinstance(configured_keys, list):
            configured_keys = [configured_keys]

        for raw_key in configured_keys:
            key = str(raw_key).strip()
            if key and key not in seen_keys:
                keys.append(key)
                seen_keys.add(key)

        return keys

    @staticmethod
    def _is_key_on_cooldown(api_key: str) -> bool:
        now = time.time()
        with _GEMINI_KEY_COOLDOWNS_LOCK:
            expires_at = _GEMINI_KEY_COOLDOWNS.get(api_key)
            if expires_at is None:
                return False
            if expires_at <= now:
                _GEMINI_KEY_COOLDOWNS.pop(api_key, None)
                return False
            return True

    def _select_next_api_key(self):
        if not self.api_keys:
            self.current_api_key = None
            return None

        total_keys = len(self.api_keys)
        start_index = self.current_api_index if self.current_api_index >= 0 else -1

        for offset in range(1, total_keys + 1):
            candidate_index = (start_index + offset) % total_keys
            candidate_key = self.api_keys[candidate_index]
            if not self._is_key_on_cooldown(candidate_key):
                self.current_api_index = candidate_index
                self.current_api_key = candidate_key
                return candidate_key

        self.current_api_key = None
        return None

    @staticmethod
    def _is_rate_limited_response(response) -> bool:
        if response is None:
            return False

        if response.status_code == 429:
            return True

        try:
            error_body = response.json().get("error", {})
        except Exception:
            return False

        error_status = str(error_body.get("status", "")).upper()
        error_message = str(error_body.get("message", "")).lower()
        return error_status == "RESOURCE_EXHAUSTED" or "rate limit" in error_message or "quota" in error_message

    @staticmethod
    def _get_retry_after_seconds(response) -> int:
        if response is not None:
            retry_after = response.headers.get("Retry-After")
            if retry_after:
                try:
                    return max(1, int(float(retry_after)))
                except (TypeError, ValueError):
                    pass

        return DEFAULT_GEMINI_KEY_COOLDOWN_SECONDS

    @staticmethod
    def _set_key_cooldown(api_key: str, cooldown_seconds: int):
        with _GEMINI_KEY_COOLDOWNS_LOCK:
            _GEMINI_KEY_COOLDOWNS[api_key] = time.time() + max(1, cooldown_seconds)

    def _handle_rate_limited_key(self, response):
        if not self.current_api_key:
            raise RuntimeError("All Gemini API keys are currently rate limited. Please wait before retrying.")

        cooldown_seconds = self._get_retry_after_seconds(response)
        self._set_key_cooldown(self.current_api_key, cooldown_seconds)

        rotated_key = self._select_next_api_key()
        if not rotated_key:
            raise RuntimeError("All Gemini API keys are currently rate limited. Please wait before retrying.")

        if self.job_id is not None:
            jobs_queue.update_job_progress(
                job_id=self.job_id,
                progress_message="Gemini key rate limited. Rotating to another configured key.",
            )

    def _process_batch(self, batch, subtitles, retries=3):
        jobs_queue.raise_if_cancel_requested(self.job_id)
        try:
            translations = request_gemini(self.model_name, self.current_api_key, batch, self.target_language,
                                          self.description)
        except requests.HTTPError as error:
            if not self._is_rate_limited_response(error.response):
                raise
            self._handle_rate_limited_key(error.response)
            if retries <= 0:
                raise
            return self._process_batch(batch, subtitles, retries - 1)
        except ValueError:
            # Smaller batches can fix a truncated or misaligned response. Splitting a
            # credential, network or quota error would only waste calls.
            if len(batch) == 1 or retries <= 0:
                raise
            mid = len(batch) // 2
            self._process_batch(batch[:mid], subtitles, retries - 1)
            self._process_batch(batch[mid:], subtitles, retries - 1)
            return

        for cue, text in zip(batch, translations):
            direction = Counter(ud.bidirectional(c) for c in text)
            if direction["R"] + direction["AL"] > direction["L"]:
                text = f"\u202b{text}\u202c"
            subtitles[int(cue["index"])].content = text
        self.current_progress += len(batch)
        self._save_progress(subtitles)
        jobs_queue.update_job_progress(job_id=self.job_id, progress_value=self.current_progress)

    def _translate_with_gemini(self):
        if not self.api_keys:
            raise ValueError("Please provide at least one valid Gemini API key.")
        if not self.current_api_key:
            raise RuntimeError("All Gemini API keys are currently rate limited. Please wait before retrying.")
        if not self.target_language:
            raise ValueError("Please provide a target language.")
        if not self.input_file:
            raise ValueError("Please provide a subtitle file.")

        jobs_queue.update_job_progress(job_id=self.job_id, progress_value=0, progress_message=self.source_srt_file)
        original = self._read_input_srt()
        subtitles = list(srt.parse(original))
        if not subtitles:
            raise ValueError("No subtitle cues to translate")
        self.current_progress = 0
        self._check_saved_progress(original, subtitles)
        jobs_queue.update_job_progress(job_id=self.job_id, progress_max=len(subtitles),
                                       progress_value=self.current_progress, progress_message=self.source_srt_file)
        for start in range(self.current_progress, len(subtitles), self.batch_size):
            batch = [{"index": str(i), "content": sub.content}
                     for i, sub in enumerate(subtitles[start:start + self.batch_size], start)]
            self._process_batch(batch, subtitles)

        jobs_queue.raise_if_cancel_requested(self.job_id)
        with staged_subtitle(self.output_file) as temporary:
            Path(temporary).write_text(srt.compose(subtitles), encoding="utf-8")
            add_translator_info(temporary, f"# Subtitles translated with {self.model_name} # ")
        try:
            self.progress_file.unlink(missing_ok=True)
        except OSError:
            logger.warning("Cannot clear completed Gemini progress.")
