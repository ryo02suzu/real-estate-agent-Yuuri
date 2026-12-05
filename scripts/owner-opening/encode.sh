#!/bin/bash
# 持ち主の動画（opening moovie）を PC のオープニングにする手順。元の動画はリポジトリに入れない（持ち主のドライブにある）。
#   1) 最後の雪山の場面を水平に直して 2560×1440 の元を作る（level.py：16〜19.5 秒で少しずつ 10° 回し、15% 拡大、左上の空を埋める）
#      ffmpeg -i opening-moovie.mp4 -f rawvideo -pix_fmt rgb24 - | python3 level.py stream \
#        | ffmpeg -f rawvideo -pix_fmt rgb24 -s 2560x1440 -r 24 -i - -an -c:v libx264 -preset slow -crf 12 -pix_fmt yuv420p master-2560.mp4
#   2) 最後の 1 秒で白（#f3f1ec）へ溶かし、5 つの形に書き出す（下）。できたものを public/opening4/ に置き、lib/app/opening.ts の ?v= を変える
set -e
IN=master-2560.mp4; OUT=out; F="fade=t=out:st=29.5:d=1.0:color=0xf3f1ec"
AV1P="tune=0:enable-qm=1"
mkdir -p $OUT
ffmpeg -y -loglevel error -i $IN -vf "$F" -an -c:v libsvtav1 -preset 5 -crf 25 -svtav1-params "$AV1P" -pix_fmt yuv420p10le -g 48 $OUT/opening-av1.webm
ffmpeg -y -loglevel error -i $IN -vf "$F,scale=1920:1080:flags=lanczos" -an -c:v libsvtav1 -preset 5 -crf 25 -svtav1-params "$AV1P" -pix_fmt yuv420p10le -g 48 $OUT/opening-av1-1080.webm
ffmpeg -y -loglevel error -i $IN -vf "$F" -an -c:v libx265 -preset slow -crf 23 -pix_fmt yuv420p10le -tag:v hvc1 -g 48 -x265-params log-level=error -movflags +faststart $OUT/opening-hevc.mp4
# AV1 を再生できない機器のふつうの画面（iPad など）向けの 1920×1080（10MB 以下に収めるため crf 25。CMP-11）
ffmpeg -y -loglevel error -i $IN -vf "$F,scale=1920:1080:flags=lanczos" -an -c:v libx265 -preset slow -crf 25 -pix_fmt yuv420p10le -tag:v hvc1 -g 48 -x265-params log-level=error -movflags +faststart $OUT/opening-hevc-1080.mp4
ffmpeg -y -loglevel error -i $IN -vf "$F,scale=1920:1080:flags=lanczos" -an -c:v libx264 -preset slow -crf 20 -profile:v high -level 4.1 -pix_fmt yuv420p -g 48 -movflags +faststart $OUT/opening.mp4
