#!/bin/bash
# tools/fix_audio_variants.sh —— 为 grey/plough 生成正确发音（这两个词是从 gray/plow 复制过来的变体名）
set -e
cd "$(dirname "$0")/../app/audio"
say -v Flo -o /tmp/grey.aiff "grey"
afconvert /tmp/grey.aiff grey-uk.m4a -f m4af -d aac
say -v Samantha -o /tmp/grey_us.aiff "grey"
afconvert /tmp/grey_us.aiff grey-us.m4a -f m4af -d aac
say -v Flo -o /tmp/plough.aiff "plough"
afconvert /tmp/plough.aiff plough-uk.m4a -f m4af -d aac
say -v Samantha -o /tmp/plough_us.aiff "plough"
afconvert /tmp/plough_us.aiff plough-us.m4a -f m4af -d aac
ls -la grey-*.m4a plough-*.m4a
