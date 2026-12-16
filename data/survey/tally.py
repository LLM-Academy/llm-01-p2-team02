import collections as C
R=[l.split() for l in open('codes.txt').read().splitlines()]
n=len(R)
G={'B':'①혜택몰라','W':'②어디서/방법','A':'②어디서/방법','F':'③가맹점아님/충전','C':'③가맹점아님/충전','G':'④더이득','O':'기타','-':'무응답'}
L={1:{'J':'가입만','N':'안씀','W':'주1~2','M':'월1~2','D':'거의매일'},3:{'X':'모른다','R':'대충','E':'정확히'},4:{'N':'처음','Y':'알았다'},
   5:{'0':'따로X','P':'가던곳','S':'포털SNS','M':'앱지도'},7:{'Y':'연결','P':'개인정보걱정','N':'안씀'},8:{'F':'자주','S':'가끔','N':'안씀'},
   0:{'1':'19-','2':'20대','3':'30대','4':'40대','5':'50대','6':'60+'}}
def pct(c,t): return ", ".join(f"{k} {v}({v*100/t:.0f}%)" for k,v in c.most_common())
def tab(rows,tag):
    t=len(rows); print(f"== {tag} n={t}")
    for i in (0,1,3,4,5,7,8): print(' ',i,pct(C.Counter(L[i][r[i]] for r in rows),t))
    print('  reason',pct(C.Counter(G[r[2]] for r in rows),t))
    sp=C.Counter(ch for r in rows for ch in r[6]); print('  spend',pct(sp,t))
    nonuse=sum(r[1] in 'JN' for r in rows); print('  가입만+안씀',nonuse,f"{nonuse*100/t:.0f}%")
    nr=sum(r[3]!='E' for r in rows); print('  요율 정확히 모름',nr,f"{nr*100/t:.0f}%")
    pos=sum(r[8] in 'FS' for r in rows); print('  AI 의향(자주+가끔)',pos,f"{pos*100/t:.0f}%")
    lk=sum(r[7] in 'YP' for r in rows); print('  연결의향(연결+걱정)',lk,f"{lk*100/t:.0f}%")
tab(R,'전체'); tab(R[:70],'기존70'); tab(R[70:],'신규43')
tab([r for r in R if r[0] in '12'],'20대이하'); tab([r for r in R if r[0] in '345'],'30~50대'); tab([r for r in R if r[0]=='6'],'60+')
