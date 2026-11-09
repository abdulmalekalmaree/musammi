#!/usr/bin/env python3
# A harness sample from a real session's recorded mic (sessions/audio/<session>.webm: joined Opus slices with no
# duration header, so the whole file is decoded and cut by sample, never seeked; memory session-audio-webm-seeking).
# usage: python3 -I session_sample.py <webm> <out dir> <id> '<json: app_riwaya, start, mode, from_s, to_s, note>'
import json, os, subprocess, sys, wave

webm, OUT, sid, extra = sys.argv[1], sys.argv[2], sys.argv[3], json.loads(sys.argv[4])
SR = 16000
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', webm, '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'],
                     check=True, capture_output=True).stdout
a = int(extra.get('from_s', 0) * SR) * 2
b = int(extra['to_s'] * SR) * 2 if extra.get('to_s') else len(raw)
data = raw[a:b]
os.makedirs(OUT, exist_ok=True)
with wave.open(f'{OUT}/{sid}.wav', 'wb') as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(data)
sample = {'id': sid, 'wav': os.path.abspath(f'{OUT}/{sid}.wav'), 'audio_s': round(len(data) / 2 / SR, 2), 'gt': [],
          'errors': [], 'audio_riwaya': extra.get('app_riwaya', 'warsh'), 'reciter': 'user', 'pace': 'user', **extra}
json.dump(sample, open(f'{OUT}/{sid}.json', 'w'), ensure_ascii=False)
print(sid, sample['audio_s'], 's')
