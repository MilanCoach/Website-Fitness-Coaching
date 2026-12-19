import test from 'node:test';
import assert from 'node:assert/strict';
import {billingFixture} from './billing-fixture.mjs';
import {berlinTimestamp} from '../assets/coaching/billing-rules.js';

for(const retained of [0,2500,5000])test(`withdrawal retains only the approved total compensation of ${retained} cents`,async()=>{
 const f=await billingFixture({method:'card'});await f.authorise();const invoice=f.activate();
 f.setNow(berlinTimestamp('2027-01-02','12:00')*1000);await f.payments.sync.reconcile(f.env,f.row.client_id);
 const input={withdrawal:true,assessmentRetentionMinor:retained,retentionReason:'Actual supplied services following the express early-start request',extraordinary:true,extraordinaryApproved:true,endDate:'2027-01-02',reason:'Statutory withdrawal'};
 const operation=await f.payments.management.preview(f.env,{clientId:f.row.client_id,kind:'cancel',input},'owner@example.com');
 assert.equal(operation.preview.refundAmount,invoice.total-retained,'Accrued support must not be added to the total compensation');
 await f.payments.management.confirm(f.env,{token:operation.token},'owner@example.com');
 await f.payments.management.confirm(f.env,{token:operation.token},'owner@example.com');
 assert.equal(f.models.creditNotes.reduce((sum,note)=>sum+note.refund_amount,0),invoice.total-retained);
 assert.equal(f.models.creditNotes.length,1);
});

test('withdrawal accounts for an earlier refund without refunding it twice',async()=>{
 const f=await billingFixture({method:'card'});await f.authorise();const invoice=f.activate();
 await f.payments.sync.reconcile(f.env,f.row.client_id);
 const partial=await f.payments.management.preview(f.env,{clientId:f.row.client_id,kind:'refund',input:{invoiceId:invoice.id,amount:'50',note:'Earlier agreed partial refund'}},'owner@example.com');
 await f.payments.management.confirm(f.env,{token:partial.token},'owner@example.com');
 f.setNow(berlinTimestamp('2027-01-02','12:00')*1000);await f.payments.sync.reconcile(f.env,f.row.client_id);
 const operation=await f.payments.management.preview(f.env,{clientId:f.row.client_id,kind:'cancel',input:{withdrawal:true,assessmentRetentionMinor:5000,retentionReason:'Actual services supplied after express request',extraordinary:true,extraordinaryApproved:true,endDate:'2027-01-02',reason:'Statutory withdrawal'}},'owner@example.com');
 assert.equal(operation.preview.refundAmount,invoice.total-10000);
 await f.payments.management.confirm(f.env,{token:operation.token},'owner@example.com');
 assert.equal(f.models.creditNotes.reduce((sum,note)=>sum+note.refund_amount,0),invoice.total-5000);
});
