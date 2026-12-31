// FIFO within a class. Normally every fifth dispatch takes the oldest job across all
// classes so even a continuous stream of live cards cannot starve a profile.
const LIVE=0, EVENT=1, FINISH=2, REQUEST=3, BROWSE=4;
class PriorityQueue {
    constructor(){
        this.lanes=Array.from({length:5},()=>[]);
        this.turn=0;
        this.seq=0;
    }
    get length(){return this.lanes.reduce((n,q)=>n+q.length,0);}
    push(job,priority){
        job.order=++this.seq;
        job.priority=priority;
        job.queuedAt=performance.now();
        this.lanes[priority].push(job);
        return job;
    }
    remove(job){
        const lane=this.lanes[job.priority], i=lane.indexOf(job);
        if(i<0)return false;
        lane.splice(i,1);
        return true;
    }
    shift(interval=5){
        const fair=++this.turn%interval===0;
        let selected;
        for(const lane of this.lanes){
            if(!lane.length)continue;
            if(!selected||lane[0].order<selected[0].order)selected=lane;
            if(!fair)break;
        }
        return selected?.shift();
    }
    drain(){this.turn=0;return this.lanes.flatMap(q=>q.splice(0));}
}
module.exports={PriorityQueue,LIVE,EVENT,FINISH,REQUEST,BROWSE};
