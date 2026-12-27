"""python tools/sheet.py out.png cols width a.png b.png ... : contact sheet"""
import sys
from PIL import Image
out,cols,w=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); ims=[Image.open(p).convert('RGB') for p in sys.argv[4:]]
ims=[i.resize((w,int(i.height*w/i.width)),Image.LANCZOS) for i in ims]; h=ims[0].height
s=Image.new('RGB',(w*cols,h*((len(ims)+cols-1)//cols)))
for k,i in enumerate(ims): s.paste(i,((k%cols)*w,(k//cols)*h))
s.save(out)
