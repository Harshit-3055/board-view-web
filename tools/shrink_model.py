# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["onnx", "onnxruntime", "numpy", "pillow"]
# ///
"""Store the detector's weights in 8 or 16 bits. They're turned back into full precision when the model loads."""
import sys, numpy as np, onnx
from onnx import numpy_helper as nh, helper, TensorProto as T
src,out,bits=sys.argv[1],sys.argv[2],int(sys.argv[3])
m=onnx.load(src); g=m.graph; new=[]; keep=[]
for init in list(g.initializer):
    a=nh.to_array(init)
    if a.dtype!=np.float32 or a.size<1024: keep.append(init); continue
    n=init.name
    if bits==16:
        keep.append(nh.from_array(a.astype(np.float16),n+"_h")); new.append(helper.make_node("Cast",[n+"_h"],[n],to=T.FLOAT,name=n+"_up"))
    else:
        # One scale for each output channel keeps the error small.
        s=np.abs(a.reshape(a.shape[0],-1)).max(1)/127; s[s==0]=1; sh=(-1,)+(1,)*(a.ndim-1)
        q=np.clip(np.round(a/s.reshape(sh)),-127,127).astype(np.int8)
        keep+= [nh.from_array(q,n+"_q"),nh.from_array(s.astype(np.float32).reshape(sh),n+"_s")]
        new+=[helper.make_node("Cast",[n+"_q"],[n+"_f"],to=T.FLOAT,name=n+"_cast"),helper.make_node("Mul",[n+"_f",n+"_s"],[n],name=n+"_mul")]
del g.initializer[:]; g.initializer.extend(keep)
nodes=new+list(g.node); del g.node[:]; g.node.extend(nodes)
onnx.checker.check_model(m); onnx.save(m,out)
