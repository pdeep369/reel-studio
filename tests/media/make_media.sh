#!/usr/bin/env bash
# Generates deterministic test media into tests/media/out/
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p out; cd out
F="ffmpeg -hide_banner -loglevel error -y"
$F -f lavfi -i "testsrc2=size=1080x1920:rate=30:duration=6" -f lavfi -i "sine=frequency=440:duration=6:sample_rate=48000" -c:v libx264 -profile:v high -pix_fmt yuv420p -g 30 -c:a aac -b:a 128k -shortest clip_a.mp4
$F -f lavfi -i "smptehdbars=size=1920x1080:rate=30:duration=5" -f lavfi -i "sine=frequency=660:duration=5:sample_rate=48000" -c:v libx264 -pix_fmt yuv420p -g 30 -c:a aac -shortest clip_b.mp4
$F -f lavfi -i "testsrc=size=1080x1920:rate=30:duration=4" -f lavfi -i "sine=frequency=330:duration=4:sample_rate=44100" -c:v libx264 -pix_fmt yuv420p -c:a aac -f mov clip_c.mov
$F -f lavfi -i "testsrc2=size=720x1280:rate=30:duration=3" -f lavfi -i "sine=frequency=550:duration=3:sample_rate=48000" -c:v libvpx-vp9 -b:v 1M -c:a libopus -shortest clip_vp9.webm
$F -f lavfi -i "gradients=size=1600x1200:seed=7" -frames:v 1 -q:v 3 photo.jpg
$F -f lavfi -i "aevalsrc='0.25*sin(2*PI*220*t)+0.8*exp(-80*mod(t,0.5))*sin(2*PI*1000*t)':d=20:s=44100" -c:a libmp3lame -b:a 160k song.mp3
$F -f lavfi -i "aevalsrc='0.5*sin(2*PI*(180+60*sin(2*PI*3*t))*t)*(0.6+0.4*sin(2*PI*4*t))':d=3:s=48000" -c:a pcm_s16le voice.wav
$F -f lavfi -i "testsrc2=size=720x1280:rate=30:duration=2" -f lavfi -i "sine=frequency=500:duration=2:sample_rate=48000" -c:v libx265 -tag:v hvc1 -pix_fmt yuv420p -c:a aac -shortest -f mov clip_hevc.mov
$F -f lavfi -i "color=c=black:s=540x960:r=30:d=4,geq=lum='255*T/4':cb=128:cr=128" -f lavfi -i "sine=frequency=700:duration=4:sample_rate=48000" -c:v libx264 -pix_fmt yuv420p -g 15 -c:a aac -shortest clip_ramp.mp4
printf "this is not a video" > broken.mp4
python3 - <<'PY'
from PIL import Image, ImageDraw
im = Image.new('RGBA', (400, 400), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
d.ellipse([20, 20, 380, 380], fill=(255, 90, 54, 255)); d.rectangle([150, 120, 250, 280], fill=(255, 255, 255, 255))
im.save('logo.png')
fr = [Image.new('RGB', (64, 64), c) for c in [(255, 0, 0), (0, 255, 0), (0, 0, 255)]]
fr[0].save('anim.gif', save_all=True, append_images=fr[1:], duration=[200, 300, 400], loop=0)
PY
# 70 s low-res video: silent first half, 440 Hz tone second half (long-source sound tests)
$F -f lavfi -i "color=c=gray:s=160x288:d=70:r=10" -f lavfi -i "aevalsrc='if(gt(t\,35)\,0.6*sin(2*PI*440*t)\,0)':s=48000:d=70" -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 96k -shortest long_tone.mp4
ls -la
