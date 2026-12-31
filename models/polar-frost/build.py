from pathlib import Path
import json, math,random
from PIL import Image
src=Path('../polar-bear-girl/pack')
dst=Path('pack')
def read(f):return json.loads((src/f).read_text('utf-8-sig'))
def save(f,d):(dst/f).write_text(json.dumps(d,ensure_ascii=False,indent=1),'utf8')
main=read('models/main.json')
bones=main['minecraft:geometry'][0]['bones']
B={b['name']:b for b in bones}
def cubes(n):return B[n]['cubes']
tex=Image.open(src/'textures/default.png').convert('RGBA')
random.seed(7)
tiles={}
def tile(color,style='silk'):
 key=(color,style)
 if key in tiles:return tiles[key]
 i=len(tiles);u,v=2+20*(i%25),324+20*(i//25)
 rgb=bytes.fromhex(color)
 for y in range(-1,17):
  for x in range(-1,17):
   a,b=max(0,min(x,15)),max(0,min(y,15))
   s=[-24,-12,-6,0,5,8,11,10,8,7,4,2,0,-4,-10,-18][a]+(7-b)*.9
   if style=='hair':s+= [0,-3,8,5,-6,1,6,6,2,0,-5,-4,6,0,2,0][a]+(12 if b in (4,5) and a%5!=0 else 0)
   if style=='fur':s+=random.choice([-7,-2,0,4,6])+(-16 if b>random.randint(11,15) else 0)
   if style=='coat':s+=(-9 if (a+b)%16==0 or (a-b)%16==0 else 0)
   if style=='metal':s+= (32 if min(a,b)==0 else -25 if max(a,b)==15 else 10 if 10<a+b<14 else 0)
   tex.putpixel((u+x,v+y),tuple(max(0,min(255,round(k+s))) for k in rgb)+(255,))
 tiles[key]=[u,v];return [u,v]
def paint(c,t):
 for f in c['uv'].values():f.update(uv=t,uv_size=[16,16])
def box(n,p,size,t,r=0):
 c=dict(origin=[round(x-y/2,4) for x,y in zip(p,size)],size=size,uv={k:{} for k in 'north south up down east west'.split()})
 if r:c.update(pivot=p,rotation=[0,0,r] if isinstance(r,(int,float)) else r)
 paint(c,t);cubes(n).append(c)
snow=tile('f4f6ff','fur');coat=tile('e5ebfc','coat');blue=tile('37538b');navy=tile('202e52');gold=tile('d59c47','metal');silver=tile('96a5c1','metal');iron=tile('465470','metal');black=tile('273044','metal');ice=tile('48e7ff');boot=tile('e6eafa')
hair=[tile(v,'hair') for v in 'd7a4cd c48dbb ae77a7 995e96 844d85 693c73 754983 88669c 967eb0 998fc0 acafda'.split()]
cubes('HairBack').clear()
# Each lock follows a chain of overlapping oriented segments.
def lock(n,pts,width,palette,depth):
 for j,((x,y,z),(X,Y,Z)) in enumerate(zip(pts,pts[1:])):
  dx,dy,dz=X-x,y-Y,Z-z
  h=math.hypot(dx,dy,dz)
  box(n,[(x+X)/2,(y+Y)/2,(z+Z)/2],[width[j],round(h+.26,4),depth],palette[j],[round(math.degrees(math.atan2(dz,dy)),3),0,round(-math.degrees(math.asin(dx/h)),3)])
for i in range(-6,7):
 a=i/6
 pts=[]
 for j,(y,w,z) in enumerate(zip([37,33,29,25,21,17,13,9,6,4],[3,4,5.8,7.9,9,9.6,9.9,9.2,8,6],[2.6,3.45,4.8,6.5,7.7,8,8.25,8.2,7.6,7])):
  pts.append((round(a*w+.38*math.sin(j+i)*j/9,3),y+max(0,j-6)*(.45*(i%3)+.5*abs(a)),round(z+.42*math.cos(i*2)-a*a*.6,3)))
 lock('HairBack',pts,[1.35,1.68,1.96,2.1,2.15,2.04,1.82,1.2,.55],[hair[k+(i%2)] for k in [2,3,4,4,5,6,7,8,9]],1.32)
for n,b in B.items():
 for c in b.get('cubes',[]):
  x,y=c['uv']['north']['uv']
  if y==20 and x<=356:paint(c,hair[{20:1,68:2,116:3,164:4,212:6,260:8,308:9,356:5}.get(x,2)])
  if y==36 and x in (84,132,180,324):paint(c,{84:coat,132:boot,180:snow,324:gold}[x])
  if y==52 and x in (4,52,196,244,292,340,388,484):paint(c,{4:boot,52:blue,196:silver,244:iron,292:black,340:navy,388:ice,484:snow}[x])
for s,side,l in [(1,'Left','L'),(-1,'Right','R')]:
 n='Rigging_'+l
 # Bring the stocking and the boot into contact.
 box(side+'Foot',[2.15*s,2.7,0],[2.19,.82,2.4],boot)
 box(side+'Foot',[2.15*s,2.85,0],[2.26,.19,2.46],snow)
 for y in (11.2,8,5):
  for j in [-1,1]:box(side+'LowerLeg',[s*3.32,y,j*.35],[.35,.43,.66],blue,[j*25,0,0])
 for j in [-1,1]:
  box(side+'Leg',[s*2.15+j*.48,13.66,-1.31],[.17,1.7,.12],blue,j*-22)
  box(side+'Arm',[s*4.23+j*.54,26.4,-2.12],[1.12,.7,.32],blue,j*22)
 box(side+'Arm',[s*4.23,26.4,-2.3],[.62,.58,.25],navy)
 box(side+'ForeArm',[s*4.35,22.32,0],[5.06,1.45,5.02],coat)
 for j in range(8):
  a=j*math.pi/4
  box(side+'ForeArm',[s*4.35+2.43*math.cos(a),21.52,2.43*math.sin(a)],[1.56,1.4,1.56],snow)
 box('BearEar_'+l,[s*3,42.02,-.73],[1.93,.84,1.15],blue,-s*17)
 box('BearEar_'+l,[s*3.86,41.7,-.68],[.67,.68,.98],blue,-s*28)
 for k in range(3):
  pts=[(s*(x+k*.55),y+k*.74,z-k*.59) for x,y,z in [(3.35,35,1.95),(4.3,31,2.8),(6.9,27,3.5),(8.9,23,3.85),(10.1,19,3.24),(11.7,15,2.6),(11.95,11,2.36),(10.9,8,2.4),(9.2,7.4,2.95)]]
  lock('HairBack',pts,[1.2,1.55,1.65,1.6,1.45,1.24,.85,.36],[hair[i-k%2] for i in [3,4,5,4,4,5,7,9]],.81)
 # Armoured joints, lights and articulated paw plates
 box(n,[s*10.5,20.1,5.86],[2.55,2.13,1.9],iron)
 box(n,[s*10.5,20.1,4.78],[1.22,1.22,.38],silver,45)
 for j in range(3):
  box(n,[s*(12.86+j*.44),31.36 if s<0 else 22.67,.95 if s<0 else 1.36],[.21,1.65-j*.24,.32],ice,s*9)
 for j in [-1,1]:
  box(n,[s*10.23+j*1.53,16.04,3.75],[.88,2.32,.85],navy,s*12)
 box(n,[s*10.22,16.1,3.58],[3.05,3.44,.86],navy,s*12)
 for j in range(4):
  box(n,[s*(8.28+1.32*j),13.82+(j-1.5)*.27,4.62],[1.25,1.23,1.63],snow,s*12)
 box('UpperBody',[s*1.96,30.24,-3.12],[1.03,1.03,.34],gold,45)
 box('UpperBody',[s*1.96,30.24,-3.36],[.57,.57,.22],navy,45)
 box('UpperBody',[s*1.96,30.24,-3.5],[.31,.31,.15],gold,45)
 for j in range(5):box('UpperBody',[s*(.6+j*.27),30.38-.36*math.sin(j*.8),-3.16],[.22,.22,.2],gold,45)
for i,(y,z,x) in enumerate([(28.3,-3.73,1.05),(26.2,-4.54,1.3),(24,-5.41,1.55)]):
 box('UpperBody',[0,y,z],[x*2,.16,.18],navy)
 box('UpperBody',[0,y-.12,z-.14],[.32,.32,.2],blue,45)
 for s in [-1,1]:
  box('UpperBody',[s*x,y,z],[1.18,1.2,1.03],snow,15*s)
  box('UpperBody',[s*x,y,z],[1.04,1.4,1.06],snow,-22*s)
n='Rigging_L'
box(n,[9.1,32.7,6.3],[4.27,1.95,2.63],iron,-26)
box(n,[10.5,34.36,4.19],[3,3,1.1],silver,27)
box(n,[10.5,34.36,3.54],[2.17,2.17,.54],black,27)
box(n,[10.5,34.36,3.21],[1.36,1.36,.25],iron,27)
for c in cubes(n)[3:7]:c['rotation'][2]=20
for c in cubes(n)[4:7]:
 for dist,w,t in [(1.68,1.02,iron),(5.96,.94,black)]:
  box(n,[10.5+dist, c['origin'][1]+.41,5.2],[.54,w,w],t,[0,15,20])
  cubes(n)[-1]['pivot']=[10.5,34.5,6]
box('Rigging_R',[-12.4,34.52,6.1],[3.26,1.46,3.62],iron)
for i in (15,16):
 c=cubes('Rigging_R')[i];c['origin'][2]-=3.6;c['size'][2]+=3.6
bones.append(dict(name='ViewLocator',parent='Head',pivot=[0,35,-3.55]))
save('models/main.json',main)
arm=read('models/arm.json')
B['fp']=arm['minecraft:geometry'][0]['bones'][0]
for c,t in zip(cubes('fp'),[coat,snow,boot,None]):
 if t:paint(c,t)
box('fp',[-4.5,14.76,0],[4.51,.41,4.51],blue)
save('models/arm.json',arm)
tex.save(dst/'textures/default.png')
meta=read('ysm.json')
meta['metadata'].update(name='Polar Frost',tips='Polar Frost | Winter Fleet')
save('ysm.json',meta)
for lang,title,tips in [('zh_cn','霜雪 · 极地舰装','紫发、雪绒大衣与极地熊爪舰装'),('en_us','Polar Frost','Winter coat and polar bear rigging')]:
 f='lang/'+lang+'.json';d=read(f);d.update({'metadata.name':title,'metadata.tips':tips,'metadata.authors.0.name':meta['metadata']['authors'][0]['name'],'metadata.authors.0.comment':'Polar Frost'});save(f,d)
for s,l,start in [(1,'L',21),(-1,'R',20)]:
 n='Rigging_'+l
 for j,c in enumerate(cubes(n)):
  if start<=j<start+13 or start+16<=j<start+23:
   for k in ['origin','pivot']:
    if k in c:
     c[k]=[round(x+t,4) for x,t in zip(c[k],[s*.47,-4,-5.55])]
 # Foreshortened hangers run from the gantry out to the cuffs
 for j in range(6):
  box(n,[s*(10.7+.15*math.cos(j)),20.25-.82*j,5.71-j*1.13],[1.02 if j%2 else .66,1.35,1.84],iron if j%2 else black,[-48,0,0])
 box(n,[s*10.7,15.61,-.51],[4.94,1.13,2.17],iron,12*s)
 for j in range(4):
  box(n,[s*(8.81+j*1.3),15.13+.26*j,-1.71],[.56,.56,.45],silver,45)
 # Connect mechanical arms behind the hair
 box(n,[s*4.3,27.35 if s<0 else 25.3,4.22],[2.6,1.87,4.66],black)
 box(n,[s*11.09,23.9 if s<0 else 20.42,6.29],[2,2.4,2.15],iron)
 for j in range(2):
  box('front_h1',[s*(2.59+j*.45),36.31-j*.43,-3.79],[.48,2.45,.35],hair[2+j],s*(9+j*3))
 box('front_h1',[s*.45,36.58,-3.96],[.58,2.26,.23],hair[2],s*8)
 box('front_h1',[s*.26,35.55,-4],[.31,.68,.22],hair[2],s*18)
 # Contrast trim for the cuffs
 box('LeftForeArm' if s>0 else 'RightForeArm',[s*4.35,23.22,-2.38],[4.71,.16,.12],blue)
box('Rigging_L',[4.03,30.53,4.24],[2.31,1.77,4.61],iron)
save('models/main.json',main)
