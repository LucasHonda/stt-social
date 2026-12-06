"""Run INSIDE the constrained worker runtime; synthetic sources only."""
import json,os,pathlib,subprocess,time,resource,re,hashlib
BASE=pathlib.Path('/data/apps/stt-social')
WORK=BASE/'cache/processing/phase1-hardware-benchmark'
WORK.mkdir(parents=True,exist_ok=True)
REPORT=BASE/'tests/phase1-hardware-benchmark.json'
rows=[]
version=subprocess.check_output(['ffmpeg','-version'],text=True).splitlines()[0]
def run(args,limit=600):
    start=time.monotonic();prev_time=start;prev_ticks=0;samples=[];rss=[]
    log=WORK/'process.log'
    with log.open('w') as f:
        p=subprocess.Popen(args,stdout=f,stderr=f)
        while p.poll() is None:
            try:
                fields=pathlib.Path('/proc/%s/stat'%p.pid).read_text().split()
                ticks=int(fields[13])+int(fields[14]);current=time.monotonic()
                samples.append(100*(ticks-prev_ticks)/os.sysconf('SC_CLK_TCK')/(current-prev_time));prev_ticks=ticks;prev_time=current
                status=pathlib.Path('/proc/%s/status'%p.pid).read_text()
                rss.append(int(re.search(r'VmRSS:\s+(\d+)',status)[1]))
            except (FileNotFoundError,TypeError):pass
            if time.monotonic()-start>limit:p.terminate();p.wait(timeout=10);break
            time.sleep(.5)
    elapsed=time.monotonic()-start
    return dict(exitCode=p.returncode,seconds=round(elapsed,3),cpuAveragePercent=round(sum(samples)/len(samples),2) if samples else None,cpuMaxPercent=round(max(samples),2) if samples else None,peakRssMiB=round(max(rss)/1024,2) if rss else None,log=log.read_text()[-3000:])

for width,height,fps,duration in [(1080,1920,30,30),(1080,1920,30,60),(1080,1920,60,60),(2160,3840,30,30)]:
    for provider in ['intel_vaapi','cpu']:
        output=WORK/('%s-%s-%s-%s-%s.mp4'%(provider,width,height,fps,duration))
        args=['ffmpeg','-hide_banner','-nostdin','-y','-threads','2','-filter_threads','2']
        if provider=='intel_vaapi':args+=['-vaapi_device','/dev/dri/renderD128']
        args+=['-f','lavfi','-i','testsrc2=size=%sx%s:rate=%s'%(width,height,fps),'-t',str(duration),'-an']
        if provider=='intel_vaapi':args+=['-vf','format=nv12,hwupload','-c:v','h264_vaapi']
        else:args+=['-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p']
        args+=['-threads','2','-b:v','8M','-maxrate','8M','-bufsize','16M','-movflags','+faststart','-progress','pipe:1',str(output)]
        row=dict(provider=provider,width=width,height=height,fps=fps,duration=duration,synthetic=True,ffmpeg=version,gpuUtilizationPercent=None,gpuMetricsReason='No accessible GPU performance counters in unprivileged worker')
        row.update(run(args))
        if row['exitCode']==0:
            probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(output)]))
            row.update(codec=probe['streams'][0]['codec_name'],pixelFormat=probe['streams'][0].get('pix_fmt'),sizeBytes=output.stat().st_size,renderFps=round(fps*duration/row['seconds'],2),speed=round(duration/row['seconds'],3),validated=True)
            # Objective comparison against the same deterministic source, first 3s.
            quality=run(['ffmpeg','-hide_banner','-threads','2','-filter_complex_threads','2','-i',str(output),'-f','lavfi','-i','testsrc2=size=%sx%s:rate=%s'%(width,height,fps),'-t','3','-filter_complex','[0:v]setpts=PTS-STARTPTS[a];[1:v]format=yuv420p,setpts=PTS-STARTPTS[b];[a][b]ssim','-f','null','-'],limit=120)
            match=re.findall(r'All:([0-9.]+)',quality['log']);row['ssimFirst3Seconds']=float(match[-1]) if match else None
        else:row['validated']=False
        rows.append(row);REPORT.write_text(json.dumps(dict(results=rows),indent=2)+'\n')
        print(json.dumps({k:v for k,v in row.items() if k!='log'}),flush=True)
        output.unlink(missing_ok=True)
    
# Real hardware decode+scale+encode validation, separate from synthetic encode tests.
source=WORK/'decode-source.mp4';target=WORK/'decode-scaled.mp4'
subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','testsrc2=size=640x360:rate=30','-t','2','-threads','2','-c:v','libx264',str(source)],check=True)
probe=run(['ffmpeg','-hide_banner','-y','-vaapi_device','/dev/dri/renderD128','-hwaccel','vaapi','-hwaccel_output_format','vaapi','-i',str(source),'-vf','scale_vaapi=w=320:h=180:format=nv12','-c:v','h264_vaapi',str(target)])
doc=json.loads(REPORT.read_text());doc['hardwareDecodeScaleEncode']=probe;REPORT.write_text(json.dumps(doc,indent=2)+'\n')
source.unlink();target.unlink(missing_ok=True);(WORK/'process.log').unlink(missing_ok=True);WORK.rmdir()
