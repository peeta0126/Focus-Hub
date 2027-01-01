"""Draws the hand-drawn art of the character themes into public/assets/themes/.

Run `python3 scripts/theme-art.py` after changing a character or adding a theme.
Those files are cached for good by the service worker, so raise VERSION here and
in src/app/themes.css whenever a drawing changes.
"""
import math
import random
from pathlib import Path

VERSION = "v1"
OUT = Path(__file__).resolve().parent.parent / "public/assets/themes" / VERSION

def cr(pts,closed=False,n=7):
    P=list(pts);out=[]
    if closed:P=[P[-1]]+P+[P[0],P[1]]
    else:P=[P[0]]+P+[P[-1]]
    for i in range(1,len(P)-2):
        a,b,c,d=P[i-1:i+3]
        for k in range(n):
            t=k/n
            out.append(tuple(.5*(2*b[j]+(c[j]-a[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t*t+(3*b[j]-a[j]-3*c[j]+d[j])*t**3) for j in (0,1)))
    out.append(P[-2]);return out
def poly(p,z=True):return 'M'+'L'.join(f'{x:.1f} {y:.1f}' for x,y in p)+('z' if z else '')
def ribbon(line,w,rnd,wob=.5,taper=True):
    """Pencil line: a stroke whose width and path wander a little."""
    n=len(line);L=[];R=[];ph=rnd.random()*6;ph2=rnd.random()*6
    for i,(x,y) in enumerate(line):
        a=line[max(0,i-1)];b=line[min(n-1,i+1)];dx,dy=b[0]-a[0],b[1]-a[1];l=math.hypot(dx,dy) or 1;nx,ny=-dy/l,dx/l
        t=i/max(1,n-1);e=min(1,.35+min(t,1-t)*9) if taper else 1
        h=w/2*e*(1+.28*math.sin(i*.37+ph)+.14*rnd.uniform(-1,1));o=wob*math.sin(i*.23+ph2)
        L.append((x+nx*(h+o),y+ny*(h+o)));R.append((x-nx*(h-o),y-ny*(h-o)))
    return poly(L+R[::-1])
def line(pts,w,c,rnd,closed=False,wob=.5,op=1):
    p=cr(pts,closed)
    if closed:p=p+p[1:4]
    return f'<path d="{ribbon(p,w,rnd,wob)}" fill="{c}"'+(f' opacity="{op}"' if op<1 else '')+'></path>'
def box(w,h,r,rnd,j=1.6):
    """Hand-drawn rounded box: evenly spaced points, each a touch off the true edge."""
    D=[]
    for (x0,y0),(x1,y1),(cx,cy),a in (((r,0),(w-r,0),(w-r,r),-90),((w,r),(w,h-r),(w-r,h-r),0),((w-r,h),(r,h),(r,h-r),90),((0,h-r),(0,r),(r,r),180)):
        n=max(1,int(math.hypot(x1-x0,y1-y0)));D+=[(x0+(x1-x0)*k/n,y0+(y1-y0)*k/n) for k in range(n)]
        m=max(2,int(r*1.57));D+=[(cx+r*math.cos(math.radians(a+90*k/m)),cy+r*math.sin(math.radians(a+90*k/m))) for k in range(m)]
    c=max(9,round(len(D)/15));o=rnd.random()*4
    return [(x+rnd.uniform(-j,j)*.55,y+rnd.uniform(-j,j)*.55) for x,y in (D[int(o+k*len(D)/c)%len(D)] for k in range(c))]
def blush(x,y,c,rnd,s=1):
    return f'<path d="{poly(cr([(x-7,y+.5),(x-4,y-3.4),(x+2,y-3.8),(x+7,y-.6),(x+5,y+3.2),(x-2,y+3.9)],True,5))}" fill="{c}" opacity=".7"></path>'
def eye(x,y,c,r,s=1,lean=0):
    p=[(x-3.6*s,y+.5*s),(x-2.4*s,y-4.6*s),(x+1.6*s+lean,y-5*s),(x+3.8*s,y-.4*s),(x+2.2*s,y+4.4*s),(x-1.8*s,y+4.6*s)]
    return f'<path d="{poly(cr(p,True))}" fill="{c}"></path><path d="{poly(cr([(x-1.4*s,y-2.6*s),(x+.2*s,y-3.6*s),(x+1*s,y-2*s),(x-.4*s,y-1.2*s)],True,4))}" fill="#FFFFFF"></path>'
def paw(x,y,fill,ln,r,flip=1,shade=None):
    f=lambda a,b:(x+a*flip,y+b)
    p=[f(-11,-9),f(-3,-13),f(7,-11),f(11,-3),f(10.5,7),f(5,13),f(-4,13.5),f(-10,9),f(-12.5,0)]
    return f'<path d="{poly(cr(p,True))}" fill="{fill}"></path>'+line(p[2:]+p[:1],2.2,ln,r,wob=.3)+line([f(-3.5,7),f(-3.2,12.5)],1.7,ln,r,wob=.1)+line([f(3,6.6),f(3.2,12.3)],1.7,ln,r,wob=.1)
def body(id,fillpts,fill,shade,r,extra=''):
    return f'<clipPath id="{id}"><path d="{fillpts}"></path></clipPath><path d="{fillpts}" fill="{fill}"></path><g clip-path="url(#{id})">{extra}</g>'
def cloud():
    r=random.Random(4);ln='#3B5F92';w='#FFFFFF'
    puffs=[[(16,136),(5,122),(4,107),(13,96),(27,95)],[(27,95),(17,82),(22,66),(37,59),(51,65)],[(51,65),(50,48),(62,35),(80,32),(97,38),(104,53)],[(104,53),(117,47),(132,53),(138,67),(133,81)],[(133,81),(147,84),(155,97),(153,113),(142,124),(138,136)]]
    pts=[q for p in puffs for q in cr(p)]
    d=poly(pts)
    a=body('cl',d,w,0,r,'')
    a+=''.join(line(p,2.7,ln,r) for p in puffs)
    a+=line([(27,95),(33,96),(38,101)],2,ln,r)+line([(104,53),(101,58),(101,64)],2,ln,r)+line([(133,81),(127,82),(123,86)],2,ln,r)
    a+=eye(63,84,'#24406B',r)+eye(94,82,'#24406B',r)+line([(72,89),(75,93),(79,90),(83,93),(86,88)],2.1,'#24406B',r,wob=.15)+blush(51,95,'#FF9FB4',r)+blush(106,92,'#FF9FB4',r)
    # a stray lock of cloud on top
    a+=line([(79,33),(75,24),(82,18),(89,22),(86,28),(81,26)],2.3,ln,r,wob=.2)
    return a,paw(50,122,w,ln,r)+paw(97,121,w,ln,r,-1)
def bunny():
    r=random.Random(9);ln='#8A3F58';w='#FFFFFF'
    out=[(25,140),(21,118),(24,99),(33,84),(46,74),(43,56),(35,34),(34,16),(42,7),(53,12),(61,30),(67,52),(70,66),(80,64),(89,65),(92,49),(101,33),(115,25),(129,30),(137,44),(136,59),(130,65),(122,57),(116,47),(109,50),(107,62),(110,73),(123,83),(132,99),(134,118),(130,140)]
    d=poly(cr(out))
    a=body('bu',d,w,0,r,f'<path d="{poly(cr([(48,58),(42,38),(42,20),(47,17),(54,33),(59,54)],True))}" fill="#FFC1D0"></path>')
    a+=line(out,2.7,ln,r)+line([(109,50),(118,38),(129,40)],1.9,ln,r)
    a+=line([(76,64),(74,56),(79,52)],1.9,ln,r,wob=.1)+line([(81,64),(83,57),(88,56)],1.9,ln,r,wob=.1)
    a+=eye(61,94,'#5A2438',r)+eye(94,93,'#5A2438',r)
    a+=f'<path d="{poly(cr([(74,99),(78,97.5),(82,99),(78.5,103)],True,4))}" fill="#D9527A"></path>'+line([(78.3,103),(77.5,107),(72,108.500),(69,105.5)],1.9,'#5A2438',r,wob=.1)+line([(77.8,107),(83,108.6),(87,105)],1.9,'#5A2438',r,wob=.1)
    a+=blush(48,104,'#FF9DB8',r)+blush(107,103,'#FF9DB8',r)
    a+=line([(36,97),(27,94)],1.4,ln,r,op=.7)+line([(37,102),(27,103)],1.4,ln,r,op=.7)+line([(119,96),(128,92)],1.4,ln,r,op=.7)+line([(119,101),(129,101)],1.4,ln,r,op=.7)
    return a,paw(50,122,w,ln,r)+paw(98,122,w,ln,r,-1)
def frog():
    r=random.Random(12);ln='#2C5E3A';g='#8FD08A'
    out=[(18,140),(13,121),(18,101),(31,86),(37,79),(32,66),(34,52),(45,44),(57,47),(64,58),(66,66),(79,68),(91,65),(93,54),(102,43),(115,42),(125,51),(126,65),(121,77),(130,85),(142,101),(146,121),(141,140)]
    d=poly(cr(out))
    a=body('fr',d,g,0,r,'')
    a+=line(out,2.8,ln,r)
    for x,y,s in((49,61,1),(109,59,-1)):
        p=[(x-10,y+1),(x-7,y-8),(x+1,y-10.5),(x+9,y-6),(x+10,y+3),(x+4,y+10),(x-5,y+9)]
        a+=f'<path d="{poly(cr(p,True))}" fill="#FFFFFF"></path>'+line(p,1.9,ln,r,True,wob=.2)+eye(x+2*s,y+1,'#1D3A28',r,1.15)
    a+=line([(55,99),(63,106),(73,108.5),(84,108),(94,105),(102,97)],2.6,'#1D3A28',r,wob=.3)+line([(52,100),(56,97)],2,'#1D3A28',r,wob=.1)+line([(100,95),(105,98)],2,'#1D3A28',r,wob=.1)
    a+=line([(76,90),(77,92.500)],2.4,ln,r,wob=0)+line([(84,90),(83.5,92.5)],2.4,ln,r,wob=0)+blush(33,104,'#FFA68E',r)+blush(127,102,'#FFA68E',r)
    # a leaf for a hat
    lf=[(78,67),(66,54),(64,38),(72,24),(88,17),(93,32),(92,50),(84,62)]
    a+=body('lf',poly(cr(lf,True)),'#4FA05A',0,r,'')+line(lf,2.3,ln,r,True)+line([(79,66),(80,48),(85,26)],1.8,ln,r,wob=.3)+line([(80,49),(72,43)],1.4,ln,r)+line([(82,40),(88,37)],1.4,ln,r)
    return a,paw(50,122,g,ln,r)+paw(98,122,g,ln,r,-1)
def mini(k,on,col,ln,i):
    r=random.Random(i*7+3)
    if k=='cloud':
        ps=[[(8,26),(3,20),(6,14),(11,14)],[(11,14),(11,8),(17,4),(23,7),(25,12)],[(25,12),(31,13),(32,20),(27,26)],[(27,26),(18,27),(8,26)]]
    elif k=='bunny':
        ps=[[(12,14),(8,8),(9,2),(13,3),(16,12)],[(16,12),(18,4),(23,1),(25,5),(21,13)],[(21,13),(27,19),(26,27),(17,30),(8,27),(7,19),(12,14)]]
    else:
        ps=[[(17,17),(9,18),(3,12),(3,5),(11,6),(17,11),(17,17)],[(17,17),(17,9),(23,3),(32,3),(31,11),(25,16),(17,17)]]
    ps=[[(x+r.uniform(-.5,.5),y+r.uniform(-.5,.5)) if 0<n<len(p)-1 else (x,y) for n,(x,y) in enumerate(p)] for p in ps]
    d=poly([q for p in ps for q in cr(p)]);id=f'm{k}{i}'
    a=''
    if on:a+=f'<clipPath id="{id}"><path d="{d}"></path></clipPath><path d="{d}" fill="{col}" ></path><g clip-path="url(#{id})">'+'</g>'
    a+=''.join(line(p,1.9,ln,r,wob=.2,op=1 if on else .75) for p in ps)
    if k=='frog':a+=line([(17,16),(16.5,23),(18,31)],2.1,ln,r,wob=.3,op=1 if on else .75)
    if on and k!='frog':a+=line([(14,19),(14.2,20.6)],2,ln,r,wob=0)+line([(20,19),(20.2,20.6)],2,ln,r,wob=0)
    return f'<svg aria-hidden="true" width="40" height="37" viewBox="-1 -1 36 34" style="overflow: visible">{a}</svg>'
NP={'home':[[(4,12),(12,4.5),(20,11.5)],[(6,11),(6.3,20),(17.8,19.8),(18,11)],[(10,20),(10.2,14.5),(14,14.3),(14.2,20)]],
'tasks':[[(4,4.5),(19.6,4.2),(20,19.8),(4.3,20),(4,4.5)],[(8,12),(11,15.4),(16.4,8.4)]],
'habit':[[(5,19.5),(9,13),(16,8)],[(7,16.5),(5,10),(10,5),(20,4),(19,13),(14,17.5),(7,16.5)]],
'note':[[(6,4),(17.8,4.3),(18.2,20),(6.2,20.2),(5.8,4)],[(9,9),(15,8.8)],[(9,13),(14.6,13.2)]],
'more':[],
'calendar':[[(4,6),(19.8,5.7),(20,20),(4.2,20.2),(4,6)],[(4.3,10.5),(19.6,10.2)],[(8.2,3.4),(8.3,7.4)],[(15.8,3.3),(15.7,7.3)]],
'user':[[(12,4),(8.4,6),(8.2,10),(12,12.2),(15.8,10),(15.4,5.8),(12,4)],[(4.5,20.5),(6.500,15.8),(12,14.2),(17.5,15.7),(19.6,20.3)]]}
def nic(k,s=24):
    r=random.Random(len(k)*5+ord(k[0]));cur='currentColor'
    def seg(p):
        q=[p[0]]
        for a,b in zip(p,p[1:]):q+=[((a[0]*2+b[0])/3,(a[1]*2+b[1])/3),((a[0]+b[0]*2)/3,(a[1]+b[1]*2)/3),b]
        return q
    if k=='more':return f'<svg aria-hidden="true" width="{s}" height="{s}" viewBox="0 0 24 24">'+''.join(f'<path d="{poly(cr([(x-1.7,y),(x,y-1.8),(x+1.8,y+.2),(x-.2,y+1.7)],True,4))}" fill="currentColor"></path>' for x,y in((5,12.3),(12,11.7),(19,12.2)))+'</svg>'
    return f'<svg aria-hidden="true" width="{s}" height="{s}" viewBox="0 0 24 24">'+''.join(line(p if k in('habit','user') else seg(p),3.4 if k=='more' else 1.9,cur,r,wob=.15) for p in NP[k])+'</svg>'
def blob(w,h,rr,col,r,ln=None):
    p=box(w,h,rr,r,2.6);d=poly(cr(p,True))
    return f'<path d="{d}" fill="{col}"></path>'+(line(p,2,ln,r,True,wob=.4) if ln else '')
def marker(w,h,col,r):
    """One pass of a highlighter: rough ends, uneven edges."""
    t=[(x,2+r.uniform(-1.3,1.3)) for x in range(0,w,16)];b=[(x+3,h-2+r.uniform(-1.3,1.3)) for x in range(w-6,-4,-16)]
    return f'<path d="{poly(cr(t+[(w+2,h*.3),(w-2,h*.6)]+b+[(-4,h*.65),(-1,h*.3)],True,4))}" fill="{col}"></path>'


THEMES = {
    "cloud": dict(draw=cloud, accent="#2C63C4", soft="#D5EAFD", stamp="#7DB5F0", line="#3B5F92"),
    "bunny": dict(draw=bunny, accent="#C23A66", soft="#FFDFE8", stamp="#FF9DB8", line="#8A3F58"),
    "frog": dict(draw=frog, accent="#237041", soft="#D3F0CE", stamp="#7CCB84", line="#2C5E3A"),
}


def save(path, view, inner, stretch=False):
    x, y, w, h = view
    path.parent.mkdir(parents=True, exist_ok=True)
    fit = ' preserveAspectRatio="none"' if stretch else ""
    path.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="{x} {y} {w} {h}"{fit}>{inner}</svg>\n')


def unwrap(svg):
    return svg[svg.index(">") + 1:svg.rindex("</svg>")]


def edge(ln, r):
    """Hand-cut edge between the colored header and the white page; repeats every 390px."""
    ys = [15 + r.uniform(-3.2, 3.2) for _ in range(10)]
    pts = [(39 * i, ys[i % 10]) for i in range(-3, 14)]
    return f'<path d="{poly(cr(pts) + [(600, 40), (-200, 40)])}" fill="#FFFFFF"></path>' + f'<path d="{ribbon(cr(pts), 2, FlatRandom(), 0)}" fill="{ln}"></path>'


class FlatRandom:
    """No wander, so both ends of a repeating tile meet."""
    def random(self): return 0
    def uniform(self, a, b): return 0


for name, t in THEMES.items():
    r = random.Random(ord(name[0]))
    d, ln = OUT / name, t["line"]
    front, paws = t["draw"]()
    save(d / "body.svg", (0, 0, 160, 136), front)
    save(d / "paws.svg", (0, 0, 160, 138), paws)
    for state in (0, 1):
        save(d / f"stamp-{'on' if state else 'off'}.svg", (-1, -1, 36, 34), unwrap(mini(name, state, t["stamp"], ln, 1)))
    frame = [(x + 3, y + 3) for x, y in box(174, 54, 22, r, 1.1)]
    save(d / "box.svg", (0, 0, 180, 60), f'<path d="{poly(cr(frame, True))}" fill="#FFFFFF"></path>' + line(frame, 2.3, ln, r, True))
    save(d / "button.svg", (-1, -1, 72, 44), blob(70, 42, 17, t["accent"], r), True)
    save(d / "day.svg", (-1, -1, 48, 56), blob(46, 54, 19, t["accent"], r), True)
    save(d / "marker.svg", (-5, 0, 72, 15), marker(62, 14, t["soft"], r), True)
    check = [(x + 2, y + 5) for x, y in box(20, 20, 5 if name == "frog" else 9, r, 1.6)]
    empty = line(check, 2, ln, r, True, wob=.3)
    save(d / "check-off.svg", (0, 0, 28, 28), empty)
    save(d / "check-on.svg", (0, 0, 28, 28), empty + line([(6, 14), (11, 20), (17, 10), (26, 1)], 3.2, t["accent"], r, wob=.3))
    save(d / "edge.svg", (0, 0, 390, 30), edge(ln, r))

for name in NP:
    save(OUT / "icons" / f"{name}.svg", (0, 0, 24, 24), unwrap(nic(name).replace("currentColor", "#000")))

# The line a form field is written on; used as a mask, so it takes any color.
save(OUT / "icons" / "line.svg", (0, 0, 400, 6), line([(2 + 36 * i, 3 + (0.5 if i % 3 else -0.4)) for i in range(12)], 2.2, "#000", random.Random(21), wob=.6), True)
