import test from 'node:test'
import assert from 'node:assert/strict'
import { validateReview, resolveAnswers } from '../reviewModel.js'
const questions = ['范围？','顺序？','其他？']
const review = {need:'按人保存',effects:['同步'],steps:['实施'],assumptions:[],criteria:['刷新'],risks:[],decisions:questions.map((question,i)=>({id:`Q${i}`,question,options:[{label:'甲'},{label:'乙'}],recommendedIndex:0,required:true}))}
const record = {review,reviewVersion:'v'}
const decisions = [{id:'Q2',customText:' 自定义 '},{id:'Q0',choiceIndex:0},{id:'Q1',choiceIndex:1}]
test('022 审阅字段合法、问题按序、推荐不能越界',()=>{
  assert.deepEqual(validateReview(review,questions),review)
  assert.throws(()=>validateReview(review,[...questions].reverse()))
  for(const bad of [{recommendedIndex:2},{options:[{label:'甲'},{label:'甲'}]},{id:'Q1'},{required:false}]){
    const r=structuredClone(review); Object.assign(r.decisions[0],bad);assert.throws(()=>validateReview(r,questions))
  }
})
test('022 三题按原题号汇总，禁止漏答、伪造答案和过期提交',()=>{
  const submit = (values,more={})=>resolveAnswers(record,{reviewVersion:'v',decisions:values,...more})
  const partial = [decisions[0]]
  assert.throws(()=>submit(partial),/第 1 题/)
  const reply = resolveAnswers(record,{reviewVersion:'v',decisions:partial},undefined,false)
  assert.equal(reply.answer,'3. 自定义')
  assert.deepEqual(reply.reviewContext,[{number:3,question:'其他？',answer:'自定义'}])
  assert.equal(submit(decisions,{clarification:'备注'}).answer,'1. 甲\n2. 乙\n3. 自定义\n备注')
  for(const bad of [[],[...decisions,decisions[0]],...['Q3','Q1'].map(id=>[{id,choiceIndex:5},...decisions.slice(1)]),[{...decisions[0],choiceIndex:0},...decisions.slice(1)]])assert.throws(()=>submit(bad))
  assert.throws(()=>submit(decisions,{reviewVersion:'old'}));assert.throws(()=>submit(decisions,{clarification:'长'.repeat(1000)}))
  assert.equal(resolveAnswers({}, {clarification:'旧答复'}).answer,'旧答复')
})
