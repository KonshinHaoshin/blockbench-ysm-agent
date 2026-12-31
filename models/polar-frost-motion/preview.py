from PIL import Image
import subprocess, json, zipfile, shutil
from pathlib import Path
target='Polar-Frost-Motion'
shutil.copyfile('exports/motion/pack.zip',target+'.zip')
shutil.copyfile('checkpoints/r0001.bbmodel',target+'.bbmodel')
with zipfile.ZipFile(target+'.zip') as z:
    assert z.testzip() is None
    bones=json.loads(z.read('models/main.json'))['minecraft:geometry'][0]['bones']
    names={b['name'] for b in bones}
    assert len(names)==len(bones)
    assert all(b.get('parent') in names or 'parent' not in b for b in bones)
    for file,actions in [('main',['run','walk','idle','swing_hand','swing_offhand']),('arm',['swing:sword'])]:
        anim=json.loads(z.read('animations/'+file+'.animation.json'))['animations']
        for name in actions:
            assert set(anim[name]['bones'])<=names
            assert all(k in anim[name]['bones'] for k in ['Paw_L','Paw_R','Flow_00_2','Turret_L'])
    print(len(bones),sum(len(b.get('cubes',[])) for b in bones),len(z.namelist()))
    print(ascii(json.loads(z.read('lang/zh_cn.json'))['metadata.name']))
with open(target+'.bbmodel',encoding='utf8') as f:
    print(len(json.load(f)['elements']))
clips=[('idle',72,1),('run',16,2),('swing_hand',24,2),('swing_offhand',24,2),('swing-sword',24,2)]
with subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pixel_format','rgb24','-video_size','480x480','-framerate','24','-i','-','-c:v','libx264','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart','motion.mp4'],stdin=subprocess.PIPE) as encoder:
    for name,frames,repeat in clips:
        for start in range(0,frames,8):
            sheet=Image.open(f'{name}-{start}.png').convert('RGB')
            for i in range(8):
                frame=sheet.crop((80,80+i*640,560,560+i*640))
                if name=='swing_hand' and start+i==10:frame.save('attack.png')
                for _ in range(repeat):
                    encoder.stdin.write(frame.tobytes())
assert encoder.returncode==0
