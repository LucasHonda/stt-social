#!/usr/bin/env python3
"""Firewall only the dedicated Claude subnet; never flush shared Docker/host rules."""
import subprocess,pathlib,json,os,ipaddress,datetime
BASE=pathlib.Path('/data/apps/stt-social');SUBNET='10.239.44.32/28';BRIDGE='sttcld0';CHAIN='STT_CLAUDE_EGRESS'
def command(*args,check=True):return subprocess.run(args,capture_output=True,text=True,check=check)
def rule(chain,*args):
    if command('iptables','-w','5','-C',chain,*args,check=False).returncode:command('iptables','-w','5','-I',chain,'1',*args)
def main():
    if os.getuid()!=0:raise SystemExit('Dedicated egress setup requires authorized root')
    networks=json.loads(command('docker','network','inspect',*command('docker','network','ls','-q').stdout.split()).stdout)
    target=ipaddress.ip_network(SUBNET)
    for network in networks:
        for config in network.get('IPAM',{}).get('Config',[]) or []:
            subnet=config.get('Subnet')
            if subnet and ipaddress.ip_network(subnet).version==4 and ipaddress.ip_network(subnet).overlaps(target) and network['Name']!='stt-social-claude-egress':raise SystemExit('Claude subnet overlaps another network; refusing firewall changes')
    command('iptables','-w','5','-N',CHAIN,check=False)
    # Order: private ranges denied first; only public TLS allowed thereafter.
    for destination in ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16','172.16.0.0/12','192.168.0.0/16','224.0.0.0/4','240.0.0.0/4']:
        if command('iptables','-w','5','-C',CHAIN,'-d',destination,'-j','REJECT',check=False).returncode:command('iptables','-w','5','-A',CHAIN,'-d',destination,'-j','REJECT')
    for args in [('-p','tcp','--dport','443','-j','ACCEPT'),('-j','REJECT')]:
        if command('iptables','-w','5','-C',CHAIN,*args,check=False).returncode:command('iptables','-w','5','-A',CHAIN,*args)
    rule('DOCKER-USER','-s',SUBNET,'-j',CHAIN)
    rule('INPUT','-i',BRIDGE,'-s',SUBNET,'-j','REJECT')
    control=BASE/'state/claude-control';control.mkdir(parents=True,exist_ok=True);os.chown(control,0,2000);os.chmod(control,0o3770)
    jobs=control/'jobs';jobs.mkdir(exist_ok=True);os.chown(jobs,1000,2000);os.chmod(jobs,0o2770)
    policy={'enforced':True,'bootId':pathlib.Path('/proc/sys/kernel/random/boot_id').read_text().strip(),'subnet':SUBNET,'bridge':BRIDGE,'scope':'Only dedicated Claude container; private networks/host blocked, public TLS allowed','verifiedAt':datetime.datetime.now(datetime.timezone.utc).isoformat()}
    temp=control/'.egress-policy.tmp';temp.write_text(json.dumps(policy));os.chown(temp,0,0);os.chmod(temp,0o444);os.replace(temp,control/'egress-policy.json')
    print(json.dumps(policy))
if __name__=='__main__':main()
