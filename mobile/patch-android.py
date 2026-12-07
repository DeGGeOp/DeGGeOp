"""npx cap add android 로 만든 프로젝트를 게임에 맞게 손봄 (CI 전용): 가로 화면·전체화면·아이콘."""
import os, re, shutil, glob

root = 'android/app/src/main'
man = f'{root}/AndroidManifest.xml'
s = open(man, encoding='utf-8').read()
s = s.replace('android:name=".MainActivity"', 'android:name=".MainActivity"\n            android:screenOrientation="sensorLandscape"', 1)
open(man, 'w', encoding='utf-8').write(s)

st = f'{root}/res/values/styles.xml'
s = open(st, encoding='utf-8').read()
s = re.sub(r'(<style name="AppTheme.NoActionBar"[^>]*>)', r'\1\n        <item name="android:windowFullscreen">true</item>', s)
open(st, 'w', encoding='utf-8').write(s)

shutil.rmtree(f'{root}/res/mipmap-anydpi-v26', ignore_errors=True)
for d, px in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
    dst = f'{root}/res/mipmap-{d}'
    for f in glob.glob(f'{dst}/ic_launcher*.png'):
        os.remove(f)
    for name in ('ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png'):
        shutil.copy(f'mobile/icon-{px}.png', f'{dst}/{name}')
print('android project patched')
