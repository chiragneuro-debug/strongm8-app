import json,sys
src,dst=sys.argv[1],sys.argv[2]
d=json.load(open(src))['content']
out={}
for s in d['sheets']:
    t=s['properties']['title']; g=[]
    for blk in s.get('data',[]):
        r0=blk.get('startRow',0); c0=blk.get('startColumn',0)
        for i,row in enumerate(blk.get('rowData',[])):
            vals=row.get('values',[])
            cells=[]
            for v in vals:
                fv=v.get('formattedValue','')
                # A link can sit on the cell, on the text inside it, or in a smart chip
                # (YouTube links pasted as chips show the video title, not the URL)
                hl=v.get('hyperlink')
                if not hl:
                    for ch in v.get('chipRuns') or []:
                        hl=((ch.get('chip') or {}).get('richLinkProperties') or {}).get('uri') or hl
                if not hl:
                    for tr in v.get('textFormatRuns') or []:
                        hl=(((tr.get('format') or {}).get('link')) or {}).get('uri') or hl
                cells.append([fv,hl] if hl else fv)
            while cells and cells[-1]=='': cells.pop()
            r=r0+i
            while len(g)<=r: g.append([])
            g[r]=['']*c0+cells
    while g and not g[-1]: g.pop()
    out[t]=g
json.dump(out,open(dst,'w'))
print(dst, len(out), sum(len(v) for v in out.values()))
