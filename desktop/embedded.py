"""Decode one selected text track into timed captions, shared by desktop and web."""
import pysubs2

from desktop.library import TEXT


def extract_text(path, track, check):
    import av
    subs = pysubs2.SSAFile()
    stream_input = hasattr(path, "read")
    with av.open(path if stream_input else str(path),
                 options={"protocol_whitelist": "none" if stream_input else "file"}) as media:
        stream = next((s for s in media.streams.subtitles if s.index == track.index), None)
        if not stream or stream.codec_context.name != track.codec or track.codec not in TEXT:
            raise ValueError("Selected subtitle track changed. Scan again.")
        for other in media.streams:
            if other.index != track.index:
                other.discard = av.stream.Discard.all
        for packet in media.demux(stream):
            check()
            if not packet.size:
                continue
            display = stream.decode2(packet)
            if not display:
                continue
            if display.pts is not None and display.pts >= 0:
                base = round(display.pts / 1000)
            elif packet.pts is not None:
                base = round(packet.pts * packet.time_base * 1000)
            else:
                raise ValueError("The subtitle stream is missing timestamps.")
            start = max(0, base + display.start_display_time)
            end = base + display.end_display_time
            if not (start < end < base + 0xFFFFFFFF):
                end = base + round((packet.duration or 0) * packet.time_base * 1000)
            if end <= start:
                raise ValueError("The subtitle stream is missing cue durations.")
            for rect in display:
                # FFmpeg's normalized ASS dialogue starts after eight metadata fields.
                fields = (rect.ass or b"").split(b",", 8)
                raw = fields[-1] if len(fields) == 9 else rect.dialogue or rect.text
                if raw:
                    subs.append(pysubs2.SSAEvent(start=start, end=end, text=raw.decode("utf-8")))
    return subs
