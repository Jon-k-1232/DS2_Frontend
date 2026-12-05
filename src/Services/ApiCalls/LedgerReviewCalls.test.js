import axios from 'axios';
import {retainerEventsCall,duplicatesCall} from './LedgerReviewCalls';
jest.mock('axios',()=>({get:jest.fn(),post:jest.fn()}));
beforeEach(()=>{jest.clearAllMocks();axios.get.mockResolvedValue({data:{status:200}});axios.post.mockResolvedValue({data:{status:200}});});
it('loads and records retainer events at the selected root',async()=>{await retainerEventsCall({accountID:1,userID:2,retainerID:7});expect(axios.get).toHaveBeenCalledWith(expect.stringContaining('/retainers/7/events/1/2'),undefined);await retainerEventsCall({accountID:1,userID:2,retainerID:7,body:{reason:'Refund'}});expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/retainers/7/events/1/2'),{reason:'Refund'});});
for(const [operation,suffix] of [['list','/duplicates/1/2?status=all&customerId=9'],['scan','/duplicates/scan/1/2'],['flag','/duplicates/1/2'],['resolve','/duplicates/8/resolve/1/2']])it(`routes ${operation}`,async()=>{await duplicatesCall({accountID:1,userID:2,operation,duplicateID:8,customerId:9,status:'all',body:{reason:'review'}});expect(operation==='list'?axios.get:axios.post).toHaveBeenCalledWith(expect.stringContaining(suffix),{reason:'review'});});
it('sends the Idempotency-Key on a retainer event write only, and marks no-answer and 5xx failures unconfirmed',async()=>{
 await retainerEventsCall({accountID:1,userID:2,retainerID:7,body:{reason:'Refund'},key:'k-1'});
 expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/retainers/7/events/1/2'),{reason:'Refund'},{headers:{'Idempotency-Key':'k-1'}});
 await retainerEventsCall({accountID:1,userID:2,retainerID:7,key:'k-1'});
 expect(axios.get).toHaveBeenCalledWith(expect.stringContaining('/retainers/7/events/1/2'),undefined);
 axios.post.mockRejectedValueOnce(Error('offline'));
 expect(await retainerEventsCall({accountID:1,userID:2,retainerID:7,body:{},key:'k-1'})).toMatchObject({status:500,unconfirmed:true});
 axios.post.mockRejectedValueOnce({response:{status:503,data:{message:'Down'}}});
 expect(await retainerEventsCall({accountID:1,userID:2,retainerID:7,body:{},key:'k-1'})).toEqual({status:503,message:'Down',unconfirmed:true});
 axios.post.mockRejectedValueOnce({response:{status:409,data:{message:'Locked'}}});
 expect(await retainerEventsCall({accountID:1,userID:2,retainerID:7,body:{},key:'k-1'})).toEqual({status:409,message:'Locked'});
});
it('does not tell the caller to retry a write that may have been committed, but still does for a read',async()=>{
 axios.post.mockRejectedValueOnce(Error('offline'));
 const write=await retainerEventsCall({accountID:1,userID:2,retainerID:7,body:{},key:'k-1'});
 expect(write).toMatchObject({status:500,unconfirmed:true});
 expect(write.message).not.toMatch(/retry/i);
 axios.get.mockRejectedValueOnce(Error('offline'));
 expect((await retainerEventsCall({accountID:1,userID:2,retainerID:7})).message).toMatch(/Please retry/);
});
it('retains conflict messages and handles network failures',async()=>{axios.post.mockRejectedValue({response:{status:409,data:{message:'Locked'}}});expect(await duplicatesCall({accountID:1,userID:2,operation:'resolve',duplicateID:1})).toEqual({status:409,message:'Locked'});axios.get.mockRejectedValue(Error('offline'));expect((await retainerEventsCall({accountID:1,userID:2,retainerID:7})).status).toBe(500);});
