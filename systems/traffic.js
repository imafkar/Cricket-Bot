// Pace ordinary messages before they reach discord.js. Its own global and
// per-route limits remain active. Interaction acknowledgements never wait here.
const config=require("../config");
const metrics=require("../utils/metrics");
const {PriorityQueue,REQUEST,BROWSE}=require("../utils/priority");

// A short flood of finishes gets first use of the ordinary request budget.
// Keep a bounded deadline on cleanup even under sustained pressure.
let endings=0;
const crowded=()=>endings>=config.CLOSING_BURST;
const cleanup=new Set();
function beginEnding(){
    endings++;
    return ()=>{
        endings--;
        if(!crowded())for(const release of cleanup)release();
    };
}
function deferCleanup(){
    if(!crowded())return;
    return new Promise(resolve=>{
        const release=()=>{
            clearTimeout(timer);
            cleanup.delete(release);
            resolve();
        };
        const timer=setTimeout(release,10000);
        cleanup.add(release);
    });
}

class MessageBudget {
    constructor(limit, windowMs=1000) {
        if(!Number.isInteger(limit)||limit<1)throw RangeError("Invalid message budget");
        this.limit=limit;
        this.windowMs=windowMs;
        this.starts=[];
        this.queue=new PriorityQueue();
        this.timer=null;
    }
    run(send,priority=REQUEST,valid) {
        return new Promise((resolve,reject)=>{
            this.queue.push({send,resolve,reject,valid},priority);
            if(this.timer && this.starts.length<this.limit && priority<BROWSE){ clearTimeout(this.timer); this.timer=null; }
            this.drain();
        });
    }
    drain() {
        if(this.timer)return;
        while(this.queue.length){
            const now=performance.now();
            while(this.starts.length && now-this.starts[0]>=this.windowMs)this.starts.shift();
            // While finals are queued leave headroom for interactive cards.
            // Any higher-priority arrival wakes this timer immediately.
            const background=this.queue.length===this.queue.lanes[BROWSE].length;
            const ceiling=background && crowded()?Math.ceil(this.limit*.75):this.limit;
            if(this.starts.length>=ceiling){
                this.timer=setTimeout(()=>{
                    this.timer=null;
                    this.drain();
                },Math.ceil(this.windowMs-(now-this.starts[0])));
                return;
            }
            const job=this.queue.shift();
            try {
                if(job.valid && !job.valid()){ job.resolve(null); continue; }
            } catch(error){ job.reject(error); continue; }
            this.starts.push(now);
            metrics.time("messageWait",now-job.queuedAt);
            metrics.count("messages");
            try {job.resolve(job.send());} catch(error){job.reject(error);}
        }
    }
}
let budget;
function enable(){budget??=new MessageBudget(config.MESSAGE_BUDGET);}
function run(send,priority,valid){return budget?budget.run(send,priority,valid):send();}
const waiting=()=>budget?.queue.length||0;
module.exports={enable,run,waiting,MessageBudget,crowded,beginEnding,deferCleanup};
