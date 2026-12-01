"""Create consistent-loudness publishing copies without rewriting source audio."""
import hashlib
import json
import math
import re
import shutil
import subprocess
from pathlib import Path

TARGET_I, TARGET_TP, TARGET_LRA = -18.0, -2.0, 11.0
FORMAT = 'aformat=sample_rates=44100:channel_layouts=stereo'
BASE = f'loudnorm=I={TARGET_I}:TP={TARGET_TP}:LRA={TARGET_LRA}'
SCRIPT_BYTES = Path(__file__).read_bytes()

def run_ffmpeg(args):
    result = subprocess.run(['ffmpeg', '-hide_banner', '-nostdin', '-nostats', *args], capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=1800)
    if result.returncode:
        raise RuntimeError('Audio processing failed: ' + result.stderr[-2500:])
    return result.stderr

def stats_from(stderr):
    objects = re.findall(r'\{\s*"input_i"[\s\S]*?\}', stderr)
    if not objects:
        raise RuntimeError('Loudness measurement was not returned')
    return json.loads(objects[-1])

def measure(path):
    return stats_from(run_ffmpeg(['-i', str(path), '-map', '0:a:0', '-vn', '-af', FORMAT + ',' + BASE + ':print_format=json', '-f', 'null', '-']))

def encoder(suffix):
    return {
        '.mp3': ['-c:a', 'libmp3lame', '-b:a', '192k', '-id3v2_version', '3'],
        '.m4a': ['-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart'],
        '.aac': ['-c:a', 'aac', '-b:a', '192k'],
        '.ogg': ['-c:a', 'libvorbis', '-q:a', '5'],
        '.opus': ['-c:a', 'libopus', '-b:a', '160k'],
        '.wav': ['-c:a', 'pcm_s16le'],
        '.flac': ['-c:a', 'flac'],
    }[suffix.lower()]

def normalize_file(source, destination):
    source, destination = Path(source), Path(destination)
    digest = hashlib.sha256(SCRIPT_BYTES)
    with source.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    key = digest.hexdigest()
    cache = Path('_audio_cache')
    cache.mkdir(exist_ok=True)
    cached = cache / (key + source.suffix.lower())
    metadata = cache / (key + '.json')
    if cached.exists() and cached.stat().st_size > 0 and metadata.exists():
        report = json.loads(metadata.read_text(encoding='utf-8'))
        shutil.copy2(cached, destination)
        return {**report, 'cached': True}
    measured = measure(source)
    numbers = {k: float(measured[k]) for k in ['input_i','input_tp','input_lra','input_thresh','target_offset']}
    if not all(math.isfinite(x) for x in numbers.values()):
        if not math.isfinite(numbers['input_i']) and numbers['input_i'] < 0:
            shutil.copy2(source, cached)
            report = {'revision': key[:16], 'status': 'silent', 'target_lufs': TARGET_I, 'cached': False}
        else:
            raise RuntimeError('Invalid loudness statistics: ' + source.name)
    else:
        filter_text = FORMAT + ',' + BASE + ''.join([
            ':measured_I=' + str(numbers['input_i']),
            ':measured_TP=' + str(numbers['input_tp']),
            ':measured_LRA=' + str(numbers['input_lra']),
            ':measured_thresh=' + str(numbers['input_thresh']),
            ':offset=' + str(numbers['target_offset']),
            ':linear=true:print_format=json',
        ])
        sample_rate = '48000' if source.suffix.lower() == '.opus' else '44100'
        encoded_stats = stats_from(run_ffmpeg(['-y', '-i', str(source), '-map', '0:a:0', '-vn', '-map_metadata', '-1', '-af', filter_text, '-ar', sample_rate, '-ac', '2', *encoder(source.suffix), str(cached)]))
        actual = measure(cached)
        output_i, output_tp = float(actual['input_i']), float(actual['input_tp'])
        if not math.isfinite(output_i) or abs(output_i - TARGET_I) > 1.0 or output_tp > -1.0:
            raise RuntimeError(f'Normalized audio outside tolerance: {source.name}: {output_i} LUFS, {output_tp} dBTP')
        report = {'revision': key[:16], 'status': 'normalized', 'input_lufs': numbers['input_i'], 'output_lufs': output_i, 'true_peak_dbtp': output_tp, 'target_lufs': TARGET_I, 'normalization_type': encoded_stats.get('normalization_type'), 'cached': False}
    metadata.write_text(json.dumps(report, ensure_ascii=False, allow_nan=False), encoding='utf-8')
    shutil.copy2(cached, destination)
    print(json.dumps({'file': source.name, **report}, ensure_ascii=False), flush=True)
    return report

def self_test():
    import os
    import tempfile
    origin = Path.cwd()
    try:
        with tempfile.TemporaryDirectory(prefix='parata-loudness-test-') as work:
            os.chdir(work)
            Path('output').mkdir()
            levels = []
            for name, gain in [('quiet', '0.1'), ('loud', '1.0')]:
                source = Path(name + '.mp3')
                run_ffmpeg(['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=8', '-af', 'volume=' + gain, '-c:a', 'libmp3lame', '-b:a', '192k', str(source)])
                original = source.read_bytes()
                report = normalize_file(source, Path('output') / source.name)
                assert source.read_bytes() == original, 'Source audio was modified'
                assert report['status'] == 'normalized'
                levels.append(report['output_lufs'])
                reused = normalize_file(source, Path('output') / source.name)
                assert reused['cached'], 'Normalized audio cache not reused'
            assert max(levels) - min(levels) < 0.5, levels
            run_ffmpeg(['-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', '4', 'silence.wav'])
            report = normalize_file(Path('silence.wav'), Path('output/silence.wav'))
            assert report['status'] == 'silent'
            print('Self-test passed: quiet/loud tracks match within 0.5 LU; sources preserved; cache reused; silence handled.', flush=True)
    finally:
        os.chdir(origin)

if __name__ == '__main__':
    import sys
    if sys.argv[1:] == ['--self-test']:
        self_test()
    else:
        raise SystemExit('Use --self-test or import normalize_file from the deployment build.')
