# -*- coding: utf-8 -*-
import logging
import os
import time
import datetime

from requests import Session, ConnectionError, Timeout, ReadTimeout
from requests.exceptions import JSONDecodeError
from subzero.language import Language

from babelfish import language_converters
from subliminal import Episode, Movie
from subliminal.score import get_equivalent_release_groups
from subliminal.utils import sanitize_release_group
from subliminal_patch.exceptions import TooManyRequests, APIThrottled
from subliminal.exceptions import DownloadLimitExceeded, AuthenticationError, ConfigurationError, ServiceUnavailable, \
    ProviderError
from .mixins import ProviderRetryMixin
from subliminal_patch.subtitle import Subtitle
from subliminal.subtitle import fix_line_ending
from subliminal_patch.providers import Provider
from subliminal_patch.subtitle import guess_matches
from subliminal_patch.utils import fix_inconsistent_naming
from subliminal.cache import region
from dogpile.cache.api import NO_VALUE
from guessit import guessit

logger = logging.getLogger(__name__)

SHOW_EXPIRATION_TIME = datetime.timedelta(weeks=1).total_seconds()
TOKEN_EXPIRATION_TIME = datetime.timedelta(hours=12).total_seconds()

retry_amount = 3
API_HOST = 'api.opensubtitles.com'
VIP_HOST = 'vip-api.opensubtitles.com'


def fix_tv_naming(title):
    """Fix TV show titles with inconsistent naming using dictionary, but do not sanitize them.

    :param str title: original title.
    :return: new title.
    :rtype: str

    """
    return fix_inconsistent_naming(title, {"Superman & Lois": "Superman and Lois",
                                           }, True)


def fix_movie_naming(title):
    return fix_inconsistent_naming(title, {
    }, True)


custom_languages = {
    'pt': 'pt-PT',
    'zh': 'zh-CN',
    'es-MX': 'ea',
}


def to_opensubtitlescom(lang):
    if lang in custom_languages.keys():
        return custom_languages[lang]
    else:
        return lang


def from_opensubtitlescom(lang):
    from_custom_languages = {v: k for k, v in custom_languages.items()}
    if lang in from_custom_languages.keys():
        return from_custom_languages[lang]
    else:
        return lang


class OpenSubtitlesComSubtitle(Subtitle):
    provider_name = 'opensubtitlescom'
    hash_verifiable = True
    hearing_impaired_verifiable = True

    def __init__(self, language, forced, hearing_impaired, page_link, file_id, releases, uploader, title, year,
                 hash_matched, file_hash=None, season=None, episode=None, imdb_match=False):
        super().__init__(language, hearing_impaired, page_link)
        language = Language.rebuild(language, hi=hearing_impaired, forced=forced)

        self.title = title
        self.year = year
        self.season = season
        self.episode = episode
        self.releases = releases
        self.release_info = releases
        self.language = language
        self.hearing_impaired = hearing_impaired
        self.forced = forced
        self.file_id = file_id
        self.page_link = page_link
        self.download_link = None
        self.uploader = uploader
        self.matches = set()
        self.hash = file_hash
        self.encoding = 'utf-8'
        self.hash_matched = hash_matched
        self.imdb_match = imdb_match

    @property
    def id(self):
        return self.file_id

    def get_matches(self, video):
        type_ = "movie" if isinstance(video, Movie) else "episode"

        # handle movies and series separately
        if type_ == "episode":
            # series
            self.matches.add('series')
            # season
            if video.season == self.season:
                self.matches.add('season')
            # episode
            if video.episode == self.episode:
                self.matches.add('episode')
            # imdb
            if self.imdb_match:
                self.matches.add('series_imdb_id')
        else:
            # title
            self.matches.add('title')
            # imdb
            if self.imdb_match:
                self.matches.add('imdb_id')

        # rest is same for both groups

        # year
        if self.imdb_match or video.year == self.year:
            self.matches.add('year')

        # release_group
        if video.release_group and self.releases:
            video_release = get_equivalent_release_groups(sanitize_release_group(video.release_group))
            guessed_subtitles_release = guessit(self.releases, options={'type': type_})
            subtitles_release = get_equivalent_release_groups(sanitize_release_group(guessed_subtitles_release.get('release_group', '')))
            if subtitles_release == video_release:
                self.matches.add('release_group')

        if self.hash_matched:
            self.matches.add('hash')

        # other properties
        self.matches |= guess_matches(video, guessit(self.releases, {"type": type_}))

        return self.matches


class OpenSubtitlesComProvider(ProviderRetryMixin, Provider):
    """OpenSubtitlesCom Provider"""
    server_hostname = API_HOST

    languages = ({Language.fromietf("es-MX")} |
                 {Language.fromopensubtitles(lang) for lang in language_converters['szopensubtitles'].codes})
    languages.update(set(Language.rebuild(lang, forced=True) for lang in languages))
    languages.update(set(Language.rebuild(lang, hi=True) for lang in languages))

    video_types = (Episode, Movie)

    def __init__(self, username=None, password=None, use_hash=True, include_ai_translated=False, api_key=None,
                 include_machine_translated=False):
        if not all((username, password)):
            raise ConfigurationError('Username and password must be specified')

        if not api_key:
            raise ConfigurationError('Api_key must be specified')

        self.session = Session()
        self.session.headers = {'User-Agent': os.environ.get("SZ_USER_AGENT", "Sub-Zero/2"),
                                'Api-Key': api_key,
                                'Content-Type': 'application/json'}
        self.token = None
        self.username = username
        self.password = password
        self.video = None
        self.use_hash = use_hash
        self.include_ai_translated = include_ai_translated
        self.include_machine_translated = include_machine_translated
        self._started = None

    def initialize(self):
        self._started = time.time()

        token = region.get("oscom_token", expiration_time=TOKEN_EXPIRATION_TIME)
        server = region.get("oscom_server", expiration_time=TOKEN_EXPIRATION_TIME)
        if not isinstance(token, str) or not token or server not in (API_HOST, VIP_HOST):
            self.login()
        else:
            self._set_session(token, server)

    def _set_session(self, token, server):
        self.token = token
        self.server_hostname = server
        if server == VIP_HOST:
            self.session.headers['Authorization'] = 'Bearer ' + token
        else:
            self.session.headers.pop('Authorization', None)

    def terminate(self):
        self.session.close()

    def ping(self):
        return self._started and (time.time() - self._started) < TOKEN_EXPIRATION_TIME

    def server_url(self):
        return f'https://{self.server_hostname}/api/v1/'

    def login(self):
        response = self.checked(
            lambda: self.session.post(self.server_url() + 'login',
                                      json={"username": self.username, "password": self.password},
                                      allow_redirects=False,
                                      timeout=30),
            is_retry=True)
        try:
            payload = response.json()
            token, server = payload['token'], payload['base_url']
            if not isinstance(token, str) or not token or server not in (API_HOST, VIP_HOST):
                raise ValueError
        except (ValueError, KeyError, TypeError):
            raise ProviderError("Invalid OpenSubtitles login response") from None

        self._set_session(token, server)
        region.set("oscom_token", token)
        region.set("oscom_server", server)

    @staticmethod
    def sanitize_external_ids(external_id):
        if isinstance(external_id, str):
            external_id = external_id.lower().lstrip('tt').lstrip('0')
        sanitized_id = external_id[:-1].lstrip('0') + external_id[-1]
        return int(sanitized_id)

    @region.cache_on_arguments(expiration_time=SHOW_EXPIRATION_TIME)
    def search_titles(self, title):
        title_id = None

        parameters = {'query': title.lower()}
        logger.debug(f'Searching using this title: {title}')

        results = self.retry(
            lambda: self.checked(
                lambda: self.session.get(self.server_url() + 'features', params=parameters, allow_redirects=False, timeout=30),
                validate_json=True,
                json_key_name='data'
            ),
            amount=retry_amount
        )

        # deserialize results
        results_dict = results.json()['data']

        # loop over results
        for result in results_dict:
            try:
                year = int(result['attributes']['year'])
            except ValueError:
                year = None

            if 'title' in result['attributes']:
                if isinstance(self.video, Episode):
                    if fix_tv_naming(title).lower() == result['attributes']['title'].lower() and \
                            (not self.video.year or self.video.year == year):
                        title_id = result['id']
                        break
                else:
                    if fix_movie_naming(title).lower() == result['attributes']['title'].lower() and \
                            (not self.video.year or self.video.year == year):
                        title_id = result['id']
                        break
            else:
                continue

        if title_id:
            logger.debug(f'Found this title ID: {title_id}')
            return self.sanitize_external_ids(title_id)

        if not title_id:
            logger.debug(f'No match found for {title}')

    @staticmethod
    def is_real_forced(attributes):
        return attributes['foreign_parts_only'] and not attributes['hearing_impaired']

    def query(self, languages, video):
        self.video = video
        if self.use_hash:
            file_hash = self.video.hashes.get('opensubtitlescom')
        else:
            file_hash = None
        logger.debug(f'Searching using this hash: {file_hash}')

        imdb_id = self.sanitize_external_ids(self.video.imdb_id) if self.video.imdb_id else None
        logger.debug(f'Searching using this IMDB ID: {imdb_id}')

        title_id = None
        if ((isinstance(self.video, Episode) and not self.video.series_imdb_id) or
                (isinstance(self.video, Movie) and not imdb_id)):
            if isinstance(self.video, Episode):
                title = self.video.series
            else:
                title = self.video.title
            logger.debug(f'Searching for this title: {title}')

            title_id = self.search_titles(title)
            logger.debug(f'Found this title ID: {title_id}')
        else:
            logger.debug(f"No need to search for a title ID. We'll use the IMDB ID instead.")

        # be sure to remove duplicates using list(set())
        langs_list = sorted(list(set([to_opensubtitlescom(lang.basename).lower() for lang in languages])))

        langs = ','.join(langs_list)
        logger.debug(f'Searching for those languages: {langs}')

        # define the proper query parameters based on the video type
        # query parameters must be alphabetically ordered to prevent redirect
        params: list[tuple[str, str | int]] = [('languages', langs)]
        if file_hash:
            params.append(('moviehash', file_hash))
        if imdb_id:
            params.append(('imdb_id', imdb_id))

        if isinstance(self.video, Episode):
            if not imdb_id and not title_id and not self.video.series_imdb_id:
                logger.debug("We don't have any ID to search for, returning empty list.")
                return []

            if self.video.episode:
                params.append(('episode_number', self.video.episode))
            if self.video.season:
                params.append(('season_number', self.video.season))

            if self.video.series_imdb_id:
                params.append(('parent_imdb_id', self.sanitize_external_ids(self.video.series_imdb_id)))
            elif title_id:
                params.append(('parent_feature_id', title_id))
        else:
            if not imdb_id and not title_id:
                logger.debug("We don't have any ID to search for, returning empty list.")
                return []

            if title_id:
                params.append(('id', title_id))

        # append the 'exclude' parameter to the list of query parameters if we don't want AI translated subtitles'
        if not self.include_ai_translated:
            logger.debug("Excluding AI translated subtitles from search results")
            params.append(('ai_translated', 'exclude'))

        # append the 'exclude' parameter to the list of query parameters if we want machine translated subtitles'
        if self.include_machine_translated:
            logger.debug("Including machine translated subtitles in search results")
            params.append(('machine_translated', 'include'))

        # sort params alphabetically to prevent redirect
        params = sorted(params, key=lambda param: param[0])
        logger.info(f'Query parameters used to query OpenSubtitles.com: {params}')

        # query the server
        res = self.retry(
            lambda: self.checked(
                lambda: self.session.get(self.server_url() + 'subtitles', params=params, allow_redirects=False, timeout=30),
                validate_json=True,
                json_key_name='data'
            ),
            amount=retry_amount
        )

        subtitles = []

        result = res.json()

        # filter out forced subtitles or not depending on the required languages
        if all([lang.forced for lang in languages]):  # only forced
            result['data'] = [x for x in result['data'] if self.is_real_forced(x['attributes'])]
        elif any([lang.forced for lang in languages]):  # also forced
            pass
        else:  # not forced
            result['data'] = [x for x in result['data'] if not self.is_real_forced(x['attributes'])]

        logger.debug(f"Query returned {len(result['data'])} subtitles")

        if len(result['data']):
            for item in result['data']:
                # ignore AI translated subtitles
                if not self.include_ai_translated:
                    if 'ai_translated' in item['attributes'] and item['attributes']['ai_translated']:
                        logger.debug("Skipping AI translated subtitles")
                        continue

                # ignore machine translated subtitles
                if ('machine_translated' in item['attributes'] and item['attributes']['machine_translated'] and not
                        self.include_machine_translated):
                    logger.debug("Skipping machine translated subtitles")
                    continue

                if 'season_number' in item['attributes']['feature_details']:
                    season_number = item['attributes']['feature_details']['season_number']
                else:
                    season_number = None

                if 'episode_number' in item['attributes']['feature_details']:
                    episode_number = item['attributes']['feature_details']['episode_number']
                else:
                    episode_number = None

                if 'moviehash_match' in item['attributes']:
                    moviehash_match = item['attributes']['moviehash_match']
                else:
                    moviehash_match = False

                try:
                    year = int(item['attributes']['feature_details']['year'])
                except TypeError:
                    year = item['attributes']['feature_details']['year']

                try:
                    # compare imdb ids to be able to use this matching status to override subtitle match guess
                    imdb_match = (item['attributes']['feature_details']['parent_imdb_id'] == self.sanitize_external_ids(
                        self.video.series_imdb_id)) \
                                 or (item['attributes']['feature_details']['imdb_id'] == self.sanitize_external_ids(
                        self.video.imdb_id))
                except Exception as e:
                    logger.debug(f"Error while comparing imdb ids: {e}")
                    imdb_match = False

                if len(item['attributes']['files']):
                    subtitle = OpenSubtitlesComSubtitle(
                        language=Language.fromietf(from_opensubtitlescom(item['attributes']['language'])),
                        forced=self.is_real_forced(item['attributes']),
                        hearing_impaired=item['attributes']['hearing_impaired'],
                        page_link=item['attributes']['url'],
                        file_id=item['attributes']['files'][0]['file_id'],
                        releases=item['attributes']['release'],
                        uploader=item['attributes']['uploader']['name'],
                        title=item['attributes']['feature_details']['movie_name'],
                        year=year,
                        season=season_number,
                        episode=episode_number,
                        hash_matched=moviehash_match,
                        imdb_match=imdb_match
                    )
                    subtitle.get_matches(self.video)
                    subtitles.append(subtitle)

        return subtitles

    def list_subtitles(self, video, languages):
        return self.query(languages, video)

    def download_subtitle(self, subtitle):
        logger.info('Downloading subtitle %r', subtitle)

        res = self.retry(
            lambda: self.checked(
                lambda: self.session.post(self.server_url() + 'download',
                                          json={'file_id': subtitle.file_id, 'sub_format': 'srt'},
                                          headers={'Accept': 'application/json',
                                                   'Content-Type': 'application/json',
                                                   'Authorization': 'Bearer ' + self.token},
                                          allow_redirects=False, timeout=30),
                validate_json=True,
                json_key_name='link'
            ),
            amount=retry_amount
        )

        logger.debug(f'params sent to the download endpoint: {res.request.body}')
        download_data = res.json()
        subtitle.download_link = download_data['link']

        r = self.retry(
            lambda: self.checked(
                # Signed file links can point to a separate download host.
                lambda: self.session.get(subtitle.download_link, timeout=30,
                                         headers={'Authorization': None, 'Api-Key': None}),
                validate_content=True
            ),
            amount=retry_amount
        )

        if not r:
            logger.debug('Could not download subtitle from signed link')
            subtitle.content = None
            return
        else:
            subtitle_content = r.content
            subtitle.content = fix_line_ending(subtitle_content)

    def reset_token(self):
        logger.debug('Authentication failed: clearing cache and attempting to login.')
        region.delete("oscom_token")
        region.delete("oscom_server")
        self.server_hostname = API_HOST
        self.session.headers.pop('Authorization', None)
        return

    def checked(self, fn, raise_api_limit=False, validate_json=False, json_key_name=None, validate_content=False,
                is_retry=False):
        """Run :fn: and check the response status before returning it.

        :param fn: the function to make an API call to OpenSubtitles.com.
        :param raise_api_limit: if True we wait a little bit longer before running the call again.
        :param validate_json: test if response is valid json.
        :param json_key_name: test if returned json contain a specific key.
        :param validate_content: test if response have a content (used with download).
        :param is_retry: prevent additional retries with login endpoint.
        :return: the response.

        """
        try:
            response = fn()
            if response.status_code == 502:
                # A POST may already have consumed quota. Only repeat reads.
                if response.request.method != 'GET':
                    raise ServiceUnavailable('OpenSubtitles.com gateway unavailable')
                raise APIThrottled()
        except APIThrottled:
            if raise_api_limit:
                raise ServiceUnavailable('OpenSubtitles.com gateway unavailable')
            logger.info("API request limit hit, waiting and trying again once.")
            time.sleep(15)
            return self.checked(fn, raise_api_limit=True, validate_json=validate_json,
                                json_key_name=json_key_name, validate_content=validate_content, is_retry=is_retry)
        except (ConnectionError, Timeout, ReadTimeout) as error:
            raise ServiceUnavailable('OpenSubtitles.com connection failed') from error
        else:
            status_code = response.status_code
            if 300 <= status_code < 400:
                raise ConfigurationError('Unexpected OpenSubtitles.com API redirect')
            if status_code == 400:
                try:
                    json_response = response.json()
                    message = json_response['message']
                except JSONDecodeError:
                    raise ProviderError('Invalid JSON returned by provider')
                else:
                    log_request_response(response)
                    raise ConfigurationError(message)
            elif status_code == 401:
                log_request_response(response)
                if validate_content:
                    raise ProviderError('Subtitle download link was rejected')
                self.reset_token()
                if is_retry:
                    raise AuthenticationError('Login failed')
                time.sleep(1)
                self.login()
                return self.checked(fn, raise_api_limit=raise_api_limit, validate_json=validate_json,
                                    json_key_name=json_key_name, validate_content=validate_content, is_retry=True)
            elif status_code == 403:
                log_request_response(response)
                raise ConfigurationError("OpenSubtitles.com denied API access. Check the application key.")
            elif status_code == 406:
                try:
                    json_response = response.json()
                    download_count = json_response['requests']
                    remaining_download = json_response['remaining']
                    quota_reset_time = json_response['reset_time']
                except JSONDecodeError:
                    raise ProviderError('Invalid JSON returned by provider')
                else:
                    log_request_response(response)
                    raise DownloadLimitExceeded(f"Daily download limit reached. {download_count} subtitles have been "
                                                f"downloaded and {remaining_download} remaining subtitles can be "
                                                f"downloaded. Quota will be reset in {quota_reset_time}.")
            elif status_code == 410:
                log_request_response(response)
                raise ProviderError("Download link has expired")
            elif status_code == 429:
                log_request_response(response)
                raise TooManyRequests()
            elif 500 <= status_code <= 599:
                raise ProviderError(response.reason)

            if status_code != 200:
                log_request_response(response)
                raise ProviderError(f'Bad status code: {response.status_code}')

            if validate_json:
                try:
                    json_test = response.json()
                except JSONDecodeError:
                    raise ProviderError('Invalid JSON returned by provider')
                else:
                    if json_key_name not in json_test:
                        raise ProviderError(f'Invalid JSON returned by provider: no {json_key_name} key in returned json.')

            if validate_content:
                if not hasattr(response, 'content'):
                    logger.error('Download link returned no content attribute.')
                    return False
                elif not response.content:
                    logger.error('Download link returned empty content.')
                    return False

        return response


def log_request_response(response):
    # The body, headers and URL may carry credentials or signed download links.
    logger.debug("OpenSubtitles.com returned HTTP %s", response.status_code)
