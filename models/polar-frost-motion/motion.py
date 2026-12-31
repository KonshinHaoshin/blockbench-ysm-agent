from pathlib import Path
import json, math
from copy import deepcopy

source = Path('../polar-frost/pack')
pack = Path('pack')
def read(path):
    return json.loads((source/path).read_text('utf-8-sig'))
def write(path, obj):
    (pack/path).write_text(json.dumps(obj,ensure_ascii=False,indent=2),'utf8')

geometry = read('models/main.json')
bones = geometry['minecraft:geometry'][0]['bones']
by_name = {bone['name']:bone for bone in bones}
def add(name,parent,pivot,cubes):
    bone = dict(name=name,parent=parent,pivot=pivot,cubes=cubes)
    bones.append(bone)
    by_name[name] = bone
    return name

# Keep each lock attached at the shared end of the previous segment.
def top(cube):
    x,y,z = cube['pivot']
    rx,_,rz = map(math.radians,cube['rotation'])
    half = (cube['size'][1]-.26)/2
    return [round(x-half*math.sin(rz),4),round(y+half*math.cos(rz)*math.cos(rx),4),round(z+half*math.cos(rz)*math.sin(rx),4)]

locks = []
back = by_name['HairBack'].pop('cubes')
assert len(back)==165
for index in range(19):
    wide = index<13
    start = index*9 if wide else 117+(index-13)*8
    sections = back[start:start+(9 if wide else 8)]
    side = (index-6)/6 if wide else (-1 if index<16 else 1)
    phase = (index%3)*.07+side*.12
    parent = 'HairBack'
    for segment,(first,last) in enumerate([(0,3),(3,6),(6,len(sections))]):
        parent = add(f'Flow_{index:02}_{segment}',parent,top(sections[first]),sections[first:last])
        locks.append((parent,side,segment,phase,wide))
for label,side in [('L',1),('R',-1)]:
    root = 'TwinTail_'+label
    fringe = by_name[root].pop('cubes')
    for j,(first,last) in enumerate([(0,8),(8,17),(17,27)]):
        strand = fringe[first:last]
        parent = add(f'FaceLock_{label}_{j}',root,strand[0]['pivot'],strand[:3])
        locks.append((parent,side,0,.15*j,False))
        parent = add(f'FaceTip_{label}_{j}',parent,strand[3]['pivot'],strand[3:])
        locks.append((parent,side,1,.15*j,False))

# The upper and lower mounts stay attached to the torso while the distal parts move.
for label,side in [('L',1),('R',-1)]:
    root = 'Rigging_'+label
    cubes = by_name[root]['cubes']
    if side==1:
        groups = {'Turret':[3,4,5,6,*range(45,54)],'Mount':[0,44],
                  'Hull':[*range(7,21),34,35,36],'Link':[2,66,*range(54,60)],
                  'Paw':[*range(21,34),*range(37,44),*range(60,65)]}
        pivots = {'Mount':[4.6,30.6,5.2],'Turret':[10.5,34.5,6],
                  'Hull':[11.5,23.9,6.4],'Link':[11.1,20.5,6.1]}
    else:
        groups = {'Turret':[14,15,16,43],'Mount':[17],
                  'Hull':[*range(14),33,34,35],'Link':[19,56,*range(44,50)],
                  'Paw':[*range(20,33),*range(36,43),*range(50,55)]}
        pivots = {'Mount':[-6.9,28.6,6.2],'Turret':[-12.5,34.5,6.1],
                  'Hull':[-10.3,29.3,6.5],'Link':[-10.8,27.3,6.1]}
    pivots['Paw']=[side*10.7,15.65,-.55]
    used=set()
    for part,indices in groups.items():
        assert not used.intersection(indices)
        used.update(indices)
        parent = {'Turret':'Mount','Paw':'Link','Link':'Hull'}.get(part)
        if side<0 and part=='Turret':parent='Hull'
        add(part+'_'+label, parent+'_'+label if parent else root, pivots[part],[cubes[i] for i in indices])
    by_name[root]['cubes']=[c for i,c in enumerate(cubes) if i not in used]
    # Recoil follows the axis of the barrel, including its rest rotation.
    turret = by_name['Turret_'+label]
    barrels = [c for i,c in enumerate(cubes) if i in ([4,5,6,*range(48,54)] if side==1 else [15,16])]
    turret['cubes']=[c for c in turret['cubes'] if c not in barrels]
    add('Barrels_'+label,turret['name'],pivots['Turret'],barrels)
    # Move the distal joints outward to clear the coat and the side locks.
    for part in ('Paw','Link'):
        bone=by_name[part+'_'+label]
        for i,c in enumerate(bone['cubes']):
            shift=1.25 if part=='Paw' else max(0,(i-1)/6)*1.25
            for key in ('origin','pivot'):
                if key in c:
                    c[key][0]=round(c[key][0]+side*shift,4)
                    c[key][2]=round(c[key][2]-shift*.67,4)
        if part=='Paw':
            bone['pivot'][0]+=side*1.25
            bone['pivot'][2]-=.84
    # Taper the outer ribbons.
    for j in range(3):
        strand=by_name[f'Flow_{(13 if side<0 else 16)+j:02}_2']
        for c in strand['cubes']:
            c['size'][0]=round(c['size'][0]*.78,3)

main = read('animations/main.animation.json')
arm = read('animations/arm.animation.json')
def curve(animation,name,times,values,channel='rotation'):
    target=animation.setdefault('bones',{}).setdefault(name,{})
    target[channel]={str(round(t,4)):[round(v,3) for v in pose] for t,pose in zip(times,values)}
def wave(cycles):
    return math.sin(2*math.pi*cycles)
for key,amount in [('idle',1),('walk',1.65),('run',2.15)]:
    anim=main['animations'][key]
    duration=anim['animation_length']
    steps=16
    times=[duration*i/steps for i in range(steps+1)]
    for name,side,segment,phase,wide in locks:
        poses=[]
        for i in range(steps+1):
            t=i/steps-phase-segment*.105
            flutter=wave(t)+.25*wave(2*t+.23)
            factor=amount*(.7 if name.startswith('Face') else 1)
            pitch=-(1.1+segment*.8)*factor*wave(t+.27)
            if key=='run' and segment==0:pitch-=7 if wide else 4
            if key=='walk' and segment==0:pitch-=2.5
            roll=factor*(1.35+segment*1.65)*flutter*(.5+.5*abs(side))
            if not wide:roll+=side*(1.5+segment)*factor*wave(t+.31)
            poses.append([pitch,1.2*factor*wave(t+.55),roll])
        curve(anim,name,times,poses)
    for label,side in [('L',1),('R',-1)]:
        for part,vector,delay in [('Mount',[-1.9,1.3*side,-1.8*side],0),('Turret',[2.7,3.5*side,1.6*side],.1),('Hull',[-1.7,1.2*side,1.1*side],.09),('Link',[2.7,1.5*side,2.4*side],.18),('Paw',[-4.5,3*side,3.6*side],.27)]:
            poses=[[v*amount*wave(i/steps-delay+side*.08) for v in vector] for i in range(steps+1)]
            curve(anim,part+'_'+label,times,poses)
    for part,sign in [('LeftSkirt',1),('RightSkirt',-1),('BackSkirt',1)]:
        curve(anim,part,times,[[(-1.4 if part=='BackSkirt' else 0)*amount*wave(i/steps-.15),0,sign*1.2*amount*wave(i/steps+.15)] for i in range(steps+1)])
    if key=='idle':
        curve(anim,'UpBody',times,[[1.25*wave(i/steps),2.2*wave(i/steps+.23),.8*wave(i/steps+.1)] for i in range(steps+1)])
        curve(anim,'Head',times,[[-1.1*wave(i/steps-.1),-1.8*wave(i/steps+.15),-1.2*wave(i/steps)] for i in range(steps+1)])
        for side,label in [(1,'Left'),(-1,'Right')]:
            curve(anim,label+'Arm',times,[[4*wave(i/steps+side*.2),0,side*(5+1.5*wave(i/steps))] for i in range(steps+1)])
            curve(anim,label+'ForeArm',times,[[-9+2.4*wave(i/steps+side*.2),0,0] for i in range(steps+1)])

# A short wind-up, a fast diagonal cut and a delayed return to guard.
def attack(side,sword=False):
    anim={'animation_length':.5,'bones':{}}
    times=[0,.05,.1,.15,.2,.25,.3,.35,.4,.45,.5]
    hand='Right' if side==1 else 'Left'
    other='Left' if side==1 else 'Right'
    def track(name,poses):
        curve(anim,name,times,[[x,side*y,side*z] for x,y,z in poses])
    zero=[0,0,0]
    track('DownBody',[zero,[0,2,1],[0,5,2],[0,4,1],[0,-3,0],[0,-6,-1],[0,-4,-1],[0,-2,0],zero,zero,zero])
    curve(anim,'UpBody',times,[[side*x,y,z] for x,y,z in [(0,0,0),(.2,-.12,.06),(.47,-.32,.1),(.31,-.45,0),(-.31,-.55,-.38),(-.62,-.65,-.52),(-.43,-.46,-.34),(-.25,-.25,-.19),(-.12,-.12,-.06),(0,-.03,0),(0,0,0)]],'position')
    track('UpBody',[zero,[0,8,1],[-4,19,5],[1,10,3],[9,-18,-3],[12,-26,-5],[9,-22,-4],[5,-13,-2],[2,-6,-1],[0,-2,0],zero])
    track('Head',[zero,[0,-5,-1],[3,-14,-3],[-1,-6,-1],[-6,12,2],[-8,18,4],[-7,16,3],[-4,10,2],[-1,5,1],[0,1,0],zero])
    track(hand+'Arm',[zero,[-18,3,15],[-60,29,23],[-97,28,18],[-80,-14,-9],[-54,-22,-19],[-37,-17,-13],[-25,-12,-8],[-12,-5,-4],[-4,-2,-1],zero])
    track(hand+'ForeArm',[zero,[-22,4,0],[-40,11,3],[-40,10,0],[-14,-3,-5],[-4,-9,-6],[-9,-7,-5],[-12,-4,-2],[-8,0,0],[-3,0,0],zero])
    track(hand+'Hand',[zero,[3,0,0],[12,1,6],[9,0,4],[-12,0,-8],[-9,0,-7],[-5,0,-4],[-2,0,-2],zero,zero,zero])
    track(other+'Arm',[zero,[3,0,-2],[10,0,-5],[4,0,-4],[-12,3,-4],[-16,3,-6],[-11,2,-4],[-8,1,-3],[-3,0,-1],zero,zero])
    for name,s,seg,phase,wide in locks:
        strength=(.67 if name.startswith('Face') else 1)*(1+.15*seg)
        offset=.025*seg+.013*phase
        def lag(t):
            u=max(0,min(1,(t-offset)/(.5-offset)))
            return math.sin(math.pi*u)**1.25
        poses=[]
        for t in times:
            u=t-offset
            sway=math.sin(2*math.pi*(u-.11)/.46)*lag(t)
            poses.append([strength*(-4-2*seg)*lag(t),side*strength*5*sway,side*strength*(4+seg*1.5)*sway+s*2*lag(t)])
        curve(anim,name,times,poses)
    for label,sign in [('L',1),('R',-1)]:
        lead=sign==-side
        for part,delay,amplitude in [('Mount',0,1),('Turret',.025,1),('Hull',.025,.8),('Link',.04,1),('Paw',.06,1)]:
            def pulse(t):
                u=max(0,min(1,(t-delay)/(.5-delay)))
                return math.sin(math.pi*u)**2
            poses=[]
            for t in times:
                power=pulse(t)*amplitude
                if part=='Mount':pose=[-5*power,side*6*power,-sign*5*power]
                if part=='Turret':pose=[9*power,side*14*power,sign*9*power]
                if part=='Hull':pose=[-3*power,side*4*power,-sign*2*power]
                if part=='Link':pose=[(-10 if lead else -4)*power,sign*5*power,-sign*7*power]
                if part=='Paw':pose=[(23 if lead else 11)*power,side*6*power,-sign*12*power]
                poses.append(pose)
            curve(anim,part+'_'+label,times,poses)
        recoil=[0,0,0,0,0,1,.64,.31,.12,0,0]
        axis=[-.91,-.33,.25] if sign==1 else [0,0,1]
        curve(anim,'Barrels_'+label,times,[[v*p*(1.3 if lead else .82) for v in axis] for p in recoil],'position')
    for label,sign in [('LeftSkirt',1),('RightSkirt',-1),('BackSkirt',0)]:
        curve(anim,label,times,[[a*(-5 if sign==0 else 1),side*a*5,sign*a*5] for a in [0,.1,.32,.46,.8,1,.9,.57,.31,.1,0]])
    if sword:
        for name,rest in [(hand+'Arm',[10,0,7.5]),(hand+'ForeArm',[0,30,0]),(hand+'Hand',[17.5,0,0])]:
            for t,pose in anim['bones'][name]['rotation'].items():
                weight=1-math.sin(math.pi*float(t)/.5)**2
                for j in range(3):pose[j]=round(pose[j]+rest[j]*weight,3)
    return anim
main['animations']['swing_hand']=attack(1)
main['animations']['swing_offhand']=attack(-1)
arm['animations']['swing:sword']=attack(1,True)
metadata=read('ysm.json')
metadata['metadata']['name']='Polar Frost Motion'
write('ysm.json',metadata)
for lang,title in [('zh_cn','霜雪 · 极地舰装（动态版）'),('en_us','Polar Frost Motion')]:
    path='lang/'+lang+'.json'
    data=read(path)
    data['metadata.name']=title
    write(path,data)
write('models/main.json',geometry)
write('animations/main.animation.json',main)
write('animations/arm.animation.json',arm)
print(len(bones),sum(len(b.get('cubes',[])) for b in bones))
