// Makes a video smaller on this device before it is uploaded: 720p (shorter side), H.264 at 1.5 Mbit/s,
// at most 30 frames a second, AAC sound — about 12 MB a minute, against ~85 MB a minute for iPhone video.
// Runs in the browser (WebCodecs, via mediabunny). Nothing leaves the device here. When this browser cannot
// do it, or the result would not be clearly smaller, the caller keeps the original file.
import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, canEncodeAudio, canEncodeVideo } from 'mediabunny';
import { SHRINK_AUDIO_BITS, SHRINK_FPS, SHRINK_SIDE, SHRINK_VIDEO_BITS, shrunkBytes } from './model';
export { shrunkBytes };

/** Output size for a picture of w×h: shorter side at most SHRINK_SIDE, both sides even (H.264 needs that). */
export function shrinkSize(w: number, h: number): { width: number; height: number } {
  const s = Math.min(1, SHRINK_SIDE / Math.min(w, h));
  const even = (x: number) => Math.max(2, Math.round((x * s) / 2) * 2);
  return { width: even(w), height: even(h) };
}

/** Worth shrinking: only when the result is expected to be at most three quarters of the original. */
export function worthShrinking(bytes: number, seconds: number | undefined): boolean {
  if (!seconds || !isFinite(seconds)) return bytes > 30 * 1024 * 1024;
  return shrunkBytes(seconds) < 0.75 * bytes;
}

export type ShrinkResult = { blob: Blob; seconds?: number } | { skipped: string };

export async function shrinkVideo(src: Blob, onProgress: (fraction: number) => void): Promise<ShrinkResult> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') return { skipped: 'this browser cannot convert video' };
  const input = new Input({ source: new BlobSource(src), formats: ALL_FORMATS });
  try {
    const vt = await input.getPrimaryVideoTrack();
    if (!vt) return { skipped: 'no picture found in the file' };
    const seconds = await input.computeDuration().catch(() => undefined);
    if (!worthShrinking(src.size, seconds)) return { skipped: 'already small' };
    const size = shrinkSize(vt.displayWidth, vt.displayHeight);
    if (!(await canEncodeVideo('avc', { ...size, bitrate: SHRINK_VIDEO_BITS }))) return { skipped: 'this device cannot make H.264 video' };
    const at = await input.getPrimaryAudioTrack();
    let audio: { codec?: 'aac'; bitrate?: number; discard?: boolean } | undefined;
    if (at) {
      if (await canEncodeAudio('aac', { numberOfChannels: Math.min(2, at.numberOfChannels), sampleRate: at.sampleRate, bitrate: SHRINK_AUDIO_BITS })) audio = { codec: 'aac', bitrate: SHRINK_AUDIO_BITS };
      else if (at.codec === 'aac') audio = {}; // copied over unchanged
      else return { skipped: 'this device cannot convert the sound' };
    }
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
    const conv = await Conversion.init({
      input,
      output,
      tracks: 'primary',
      video: { codec: 'avc', ...size, fit: 'fill', bitrate: SHRINK_VIDEO_BITS, frameRate: Math.min(SHRINK_FPS, (await vt.computePacketStats(50).catch(() => null))?.averagePacketRate || SHRINK_FPS) },
      audio,
      showWarnings: false,
    });
    if (!conv.isValid) return { skipped: 'this file cannot be converted here' };
    // Never a smaller file that lost its picture or its sound (e.g. a browser that cannot read iPhone HEVC video).
    if (!conv.utilizedTracks.includes(vt) || (at && !conv.utilizedTracks.includes(at))) return { skipped: 'this browser cannot read this video' };
    conv.onProgress = (p) => onProgress(Math.max(0, Math.min(1, p)));
    await conv.execute();
    const buf = output.target.buffer;
    if (!buf) return { skipped: 'the conversion gave no file' };
    const blob = new Blob([buf], { type: 'video/mp4' });
    if (blob.size >= 0.9 * src.size) return { skipped: 'not smaller' };
    return { blob, seconds };
  } catch (e: any) {
    return { skipped: `conversion failed (${e?.message || e})` };
  } finally {
    input.dispose?.();
  }
}
