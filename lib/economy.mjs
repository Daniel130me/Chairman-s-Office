import {CHAIRMAN_MATTERS} from './chairman-matters.mjs';
import {sql,transaction,uid} from '../backend/src/db.mjs';
import {marketImpactForDay} from './market-impact-rules.mjs';
import {formatRecords,reportHeader,money} from './report-format.mjs';
import {EconomyError,accounts,amountString,operationKey,chartOfAccounts,deriveFinancialStatement} from './economy-rules.mjs';
import {validTaskType,canAssignTask} from './task-rules.mjs';
import {withLiveValuation,RECENT_DAYS} from './company-valuation.mjs';
export {EconomyError};

async function ensureChart(q,userId,companyId){
 for(const [code,name,type,normal] of chartOfAccounts)await q('INSERT INTO company_chart_accounts(id,user_id,company_id,code,name,account_type,normal_balance) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(user_id,company_id,code) DO NOTHING',[uid(),userId,companyId,code,name,type,normal]);
}
async function initialize(q,userId,companyId){
 const c=(await q('SELECT * FROM companies WHERE user_id=$1 AND id=$2 FOR UPDATE',[userId,companyId]))[0];
 if(!c||c.disposed_at)throw new EconomyError('Company unavailable or disposed.',404);
 await ensureChart(q,userId,companyId);
 const created=await q(`INSERT INTO company_economy(company_id,user_id,annual_sales_assumption)
 VALUES($1,$2,greatest(0,coalesce($3::numeric,0))) ON CONFLICT DO NOTHING RETURNING company_id`,[companyId,userId,c.revenue]);
 if(created.length){
   await q(`INSERT INTO economy_journal(id,user_id,company_id,operation_key,kind,debit,credit,amount,description,actor)
   SELECT $1,$2,$3,$4,'opening','cash','equity',round($5::numeric,2),'Opening balance','Treasury'
   WHERE round($5::numeric,2)>0`,[uid(),userId,companyId,'opening:'+companyId,c.cash||0]);
 }
 return c;
}
async function totals(q,userId,companyId){
 return (await q(`SELECT coalesce(sum(CASE WHEN debit='cash' THEN amount WHEN credit='cash' THEN -amount ELSE 0 END),0)::text cash,
 (coalesce(sum(amount) FILTER(WHERE credit='revenue'),0)-coalesce(sum(amount) FILTER(WHERE debit='revenue'),0))::text revenue,
 (coalesce(sum(amount) FILTER(WHERE debit IN ('expense','payroll_expense','cost_of_goods_sold','tax_expense','depreciation_expense','interest_expense')),0)-coalesce(sum(amount) FILTER(WHERE credit IN ('expense','payroll_expense','cost_of_goods_sold','tax_expense','depreciation_expense','interest_expense')),0))::text expenses
 FROM economy_journal WHERE user_id=$1 AND company_id=$2`,[userId,companyId]))[0];
}
async function post(q,c,key,kind,amount,description,actor,effectiveAt=null){
 const [debit,credit]=accounts(kind);
 const prior=(await q('SELECT * FROM economy_journal WHERE user_id=$1 AND operation_key=$2',[c.user_id,key]))[0];
 if(prior){
  if(prior.company_id!==c.id||prior.kind!==kind||prior.amount!==amount||prior.description!==description)throw new EconomyError('Operation reference already used for a different transaction.',409);
  return prior;
 }
 if(credit==='cash'){
  const sufficient=(await q(`SELECT (coalesce(sum(CASE WHEN debit='cash' THEN amount WHEN credit='cash' THEN -amount ELSE 0 END),0)>=$3::numeric) AS ok
  FROM economy_journal WHERE user_id=$1 AND company_id=$2`,[c.user_id,c.id,amount]))[0];
  if(!sufficient.ok)throw new EconomyError('Insufficient company cash.',409);
 }
 const entry=(await q(`INSERT INTO economy_journal(id,user_id,company_id,operation_key,kind,debit,credit,amount,description,actor,effective_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,coalesce($11::timestamptz,now())) RETURNING *`,[uid(),c.user_id,c.id,key,kind,debit,credit,amount,description,actor,effectiveAt]))[0];
 await q('INSERT INTO events(id,user_id,world_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6)',[uid(),c.user_id,c.world_id,'financial-transaction',c.name+' · '+kind,actor+': '+description+' · USD '+amount]);
 const balance=await totals(q,c.user_id,c.id);
 await q('UPDATE companies SET cash=$1 WHERE id=$2 AND user_id=$3',[balance.cash,c.id,c.user_id]);
 return entry;
}
export async function recordOperationsEntry(q,company,key,kind,amount,description){if(!["stock-count-loss","stock-count-gain","customer-refund","customer-return-cost","supplier-refund","supplier-return-gain","supplier-return-loss","invoice-credit","supplier-credit","supplier-credit-gain"].includes(kind))throw new EconomyError('Invalid operations entry.');const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,kind,amount,description,'Business operations');}
export async function recordIntercompanyEntry(q,company,key,kind,amount,description){if(!['intercompany-advance','intercompany-receipt','intercompany-repayment','intercompany-collection'].includes(kind))throw new EconomyError('Invalid intercompany entry.');const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,kind,amount,description,'Group treasury');}
export async function recordSystemInvoice(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'invoice',amount,description,actor);}
export async function recordSystemInvoicePayment(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'invoice-payment',amount,description,actor);}
export async function recordSystemPayroll(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'payroll',amount,description,actor);}
export async function recordSystemPurchase(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'purchase',amount,description,actor);}
export async function recordSystemCOGS(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'cogs',amount,description,actor);}
export async function recordSystemSupplierPayment(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'supplier-payment',amount,description,actor);}
export async function recordSystemAssetPurchase(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'asset-purchase',amount,description,actor);}
export async function recordSystemLoanDraw(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'loan-draw',amount,description,actor);}
export async function recordAcquisitionEntry(q,company,key,kind,amount,description){if(!['acquired-intangibles','acquired-payable','acquired-payable-payment','intangible-amortization','intangible-impairment'].includes(kind))throw new EconomyError('Unsupported acquisition entry.');const locked=await initialize(q,company.user_id,company.id);if(Number(amount)>0)return post(q,locked,key,kind,amount,description,'Acquisition accounting');return locked;}
export async function recordAcquiredFixedAssets(q,company,key,amount,description){const locked=await initialize(q,company.user_id,company.id);if(Number(amount)>0)return post(q,locked,key,'acquired-fixed-assets',amount,description,'Acquisition accounting');return locked;}
export async function recordSystemInvestmentPurchase(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'investment-purchase',amount,description,actor);}
export async function recordSystemInvestmentImpairment(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'investment-impairment',amount,description,actor);}
export async function recordSystemInvestmentGain(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'investment-gain',amount,description,actor);}
export async function recordSystemInvestmentSale(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'investment-sale',amount,description,actor);}
export async function recordSystemInterestAccrual(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'interest-accrual',amount,description,actor);}
export async function recordSystemAccruedInterestPayment(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'accrued-interest-payment',amount,description,actor);}
export async function recordSystemInterestPayment(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'interest-payment',amount,description,actor);}
export async function recordSystemLoanPayment(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'loan-payment',amount,description,actor);}
export async function recordSystemSale(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'sale',amount,description,actor);}
export async function recordSystemExpenseRefund(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'expense-refund',amount,description,actor);}
export async function recordSystemExpense(q,company,key,amount,description,actor){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'expense',amount,description,actor);}
export async function recordTransaction(user,companyId,body){
 const kind=body.kind;
 if(!['sale','expense','capital'].includes(kind))throw new EconomyError('Select a transaction type.');
 const amount=amountString(body.amount),key='chairman:'+operationKey(body.operationKey);
 const description=String(body.description||'').trim().slice(0,240);
 if(!description)throw new EconomyError('Describe the transaction.');
 return transaction(async q=>{
  const c=await initialize(q,user.id,companyId);
  return post(q,c,key,kind,amount,description,'Chairman');
 });
}
// Each row carries the company's live valuation (lib/company-valuation.mjs), with the
// starting one kept as base_valuation.
export async function companyStatementRows(q,userId,companyId=null){return (await q(`SELECT c.id,c.name,c.sector,c.valuation,c.valuation AS base_valuation,c.ownership_percentage,e.started_at,e.annual_sales_assumption,
 coalesce(sum(j.amount) FILTER(WHERE j.kind='opening' AND j.debit='cash'),0)::text opening_cash,
 (coalesce(sum(j.amount) FILTER(WHERE j.credit='revenue' AND j.effective_at>=now()-($3::int*interval '1 day')),0)
  -coalesce(sum(j.amount) FILTER(WHERE j.debit='revenue' AND j.effective_at>=now()-($3::int*interval '1 day')),0))::text recent_revenue,
 least($3::int,greatest(0,extract(epoch FROM now()-e.started_at)/86400))::float recent_days,
 coalesce(sum(CASE WHEN j.debit='cash' THEN j.amount WHEN j.credit='cash' THEN -j.amount ELSE 0 END),0)::text cash,
 (coalesce(sum(j.amount) FILTER(WHERE j.credit='revenue'),0)-coalesce(sum(j.amount) FILTER(WHERE j.debit='revenue'),0))::text revenue,
 (coalesce(sum(j.amount) FILTER(WHERE j.debit IN ('expense','payroll_expense','cost_of_goods_sold','tax_expense','depreciation_expense','interest_expense')),0)-coalesce(sum(j.amount) FILTER(WHERE j.credit IN ('expense','payroll_expense','cost_of_goods_sold','tax_expense','depreciation_expense','interest_expense')),0))::text expenses,
 coalesce(sum(CASE WHEN j.debit='accounts_receivable' THEN j.amount WHEN j.credit='accounts_receivable' THEN -j.amount ELSE 0 END),0)::text receivables,
 coalesce(sum(CASE WHEN j.debit='inventory' THEN j.amount WHEN j.credit='inventory' THEN -j.amount ELSE 0 END),0)::text inventory,
 coalesce(sum(CASE WHEN j.debit='fixed_assets' THEN j.amount WHEN j.credit='fixed_assets' THEN -j.amount ELSE 0 END),0)::text fixed_assets,
 coalesce(sum(CASE WHEN j.debit='intangible_assets' THEN j.amount WHEN j.credit='intangible_assets' THEN -j.amount ELSE 0 END),0)::text intangible_assets,
 coalesce(sum(CASE WHEN j.credit='acquired_payables' THEN j.amount WHEN j.debit='acquired_payables' THEN -j.amount ELSE 0 END),0)::text acquired_payables,
 coalesce(sum(CASE WHEN j.debit='investments' THEN j.amount WHEN j.credit='investments' THEN -j.amount ELSE 0 END),0)::text investments,
 coalesce(sum(CASE WHEN j.credit='accounts_payable' THEN j.amount WHEN j.debit='accounts_payable' THEN -j.amount ELSE 0 END),0)::text payables,
 coalesce(sum(CASE WHEN j.credit='tax_payable' THEN j.amount WHEN j.debit='tax_payable' THEN -j.amount ELSE 0 END),0)::text tax_payable,
 coalesce(sum(CASE WHEN j.credit='loans_payable' THEN j.amount WHEN j.debit='loans_payable' THEN -j.amount ELSE 0 END),0)::text loans_payable,
 coalesce(sum(CASE WHEN j.credit='interest_payable' THEN j.amount WHEN j.debit='interest_payable' THEN -j.amount ELSE 0 END),0)::text interest_payable,
 coalesce(sum(CASE WHEN j.credit IN ('equity','retained_earnings') THEN j.amount WHEN j.debit IN ('equity','retained_earnings') THEN -j.amount ELSE 0 END),0)::text contributed_equity
 FROM companies c JOIN company_economy e ON e.company_id=c.id AND e.user_id=c.user_id
 LEFT JOIN economy_journal j ON j.company_id=c.id AND j.user_id=c.user_id
 WHERE c.user_id=$1 AND ($2::uuid IS NULL OR c.id=$2) AND c.disposed_at IS NULL GROUP BY c.id,e.company_id ORDER BY c.name`,[userId,companyId,RECENT_DAYS])).map(withLiveValuation);}
export async function closingCompanyStatement(q,userId,companyId){await initialize(q,userId,companyId);const [row]=await companyStatementRows(q,userId,companyId);if(!row)throw new EconomyError('Company unavailable.',404);return deriveFinancialStatement(row);}
export async function recordRetainedInterestGain(q,company,key,amount,description){const locked=await initialize(q,company.user_id,company.id);return post(q,locked,key,'retained-interest-gain',amount,description,'Disposal accounting');}
export async function economySnapshot(userId){
 const ids=await sql('SELECT id FROM companies WHERE user_id=$1 AND disposed_at IS NULL ORDER BY id',[userId]);
 for(const c of ids)await transaction(async q=>{const [active]=await q('SELECT id FROM companies WHERE id=$1 AND user_id=$2 AND disposed_at IS NULL FOR UPDATE',[c.id,userId]);if(active)await initialize(q,userId,c.id);});
 const companies=await companyStatementRows(sql,userId);
 const financialStatements=companies.map(deriveFinancialStatement);
 const journal=await sql('SELECT j.*,c.name AS company_name FROM economy_journal j JOIN companies c ON c.id=j.company_id AND c.user_id=j.user_id WHERE j.user_id=$1 ORDER BY j.effective_at DESC,j.id LIMIT 100',[userId]);
 const tasks=await sql('SELECT t.*,c.name AS assignee_name FROM business_tasks t JOIN contacts c ON c.id=t.assignee_id AND c.user_id=t.user_id WHERE t.user_id=$1 ORDER BY t.created_at DESC LIMIT 100',[userId]);
 return {companies,journal,tasks,financialStatements};
}
// Daily operating model, not an historical reconstruction. Each day is a distinct durable action.
export async function advanceEconomy(userId){
 const list=await sql('SELECT id FROM companies WHERE user_id=$1 AND disposed_at IS NULL ORDER BY id',[userId]);
 for(const item of list)await transaction(async q=>{
  const [active]=await q('SELECT id FROM companies WHERE id=$1 AND user_id=$2 AND disposed_at IS NULL FOR UPDATE',[item.id,userId]);if(!active)return;
  const c=await initialize(q,userId,item.id);
  const marketMoves=await q(`SELECT revenue_impact_bps,expense_impact_bps,impact_starts_on::text AS starts_on,impact_expires_on::text AS expires_on
   FROM market_moves WHERE company_id=$1 AND impact_starts_on IS NOT NULL AND impact_expires_on IS NOT NULL
   AND created_at>=now()-interval '45 days' ORDER BY created_at DESC LIMIT 100`,[c.id]);
  for(let i=0;i<3;i++){
   const e=(await q(`SELECT next_day::text AS day,round(annual_sales_assumption/365,2)::text AS sales,
   round(annual_sales_assumption/365*cost_ratio,2)::text AS costs
   FROM company_economy WHERE company_id=$1 AND next_day<=(now() AT TIME ZONE 'UTC')::date FOR UPDATE`,[c.id]))[0];
   if(!e)break;
   const effect=marketImpactForDay(marketMoves,e.day);
   const sales=Math.round(Number(e.sales)*(1+effect.revenueBps/10000)*100)/100;
   const costs=Math.round(Number(e.costs)*(1+effect.expenseBps/10000)*100)/100;
   const signed=value=>(value>0?'+':'')+(value/100).toFixed(2)+'%';
   const marketNote=effect.revenueBps||effect.expenseBps?' (market conditions: sales '+signed(effect.revenueBps)+', costs '+signed(effect.expenseBps)+')':'';
   const key='operation:'+c.id+':'+e.day;
   if(sales>0)await post(q,c,key+':sale','sale',sales,'Customer receipts'+marketNote,'Treasury',e.day+'T00:00:00Z');
   if(costs>0)await post(q,c,key+':cost','expense',costs,'Operating costs'+marketNote,'Treasury',e.day+'T00:00:00Z');
   await q('UPDATE company_economy SET next_day=next_day+1 WHERE company_id=$1',[c.id]);
  }
 });
}
export async function assignTask(user,body){
 const taskType=body.taskType||'general';
 if(!validTaskType(taskType))throw new EconomyError('Invalid task type.');
 const key='task:'+operationKey(body.operationKey),title=String(body.title||'').trim().slice(0,140),detail=String(body.detail||'').trim().slice(0,2000);
 if(!title||!detail)throw new EconomyError('Provide a title and instructions.');
 return transaction(async q=>{
  const w=(await q('SELECT id FROM worlds WHERE user_id=$1 FOR UPDATE',[user.id]))[0];
  if(!w)throw new EconomyError('Empire unavailable.',404);
  const person=(await q("SELECT id,name,title FROM contacts WHERE id=$1 AND user_id=$2 AND world_id=$3 AND kind='internal'",[body.assigneeId,user.id,w.id]))[0];
  if(!person)throw new EconomyError('Select an internal executive.',404);
  const c=body.companyId?await initialize(q,user.id,body.companyId):null;
  if(!canAssignTask(taskType,person.title))throw new EconomyError('This executive is not authorized for that task type.',403);
  if(['financial-review','contract-review','portfolio-review'].includes(taskType)&&!c)throw new EconomyError('Select a company for this task.');
  const previous=(await q('SELECT * FROM business_tasks WHERE user_id=$1 AND operation_key=$2',[user.id,key]))[0];
  if(previous){
   if(previous.assignee_id!==person.id||previous.company_id!==(c?.id||null)||previous.title!==title||previous.detail!==detail||previous.task_type!==taskType)throw new EconomyError('Operation reference already used.',409);
   return previous;
  }
  const task=(await q('INSERT INTO business_tasks(id,user_id,world_id,company_id,assignee_id,title,detail,operation_key,task_type) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',[uid(),user.id,w.id,c?.id||null,person.id,title,detail,key,taskType]))[0];
  await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[uid(),user.id,w.id,person.id,'task-assigned',title,'Assigned by '+(body.assignedBy||'Chairman')+' to '+person.name+': '+detail]);
  return task;
 });
}
export async function cancelTask(user,taskId){
 return transaction(async q=>{
  const t=(await q("UPDATE business_tasks SET status='cancelled',completed_at=now() WHERE id=$1 AND user_id=$2 AND status='assigned' RETURNING *",[taskId,user.id]))[0];
  if(!t)throw new EconomyError('Task is not available for cancellation.',409);
  await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[uid(),user.id,t.world_id,t.assignee_id,'task-cancelled',t.title,'Cancelled by Chairman']);
  return t;
 });
}

// Execute only task types with deterministic, evidence-backed handlers.
export async function executeBusinessTasks(userId){
 const tasks=await sql("SELECT id FROM business_tasks WHERE user_id=$1 AND status='assigned' AND task_type<>'general' ORDER BY created_at LIMIT 8",[userId]);
 for(const item of tasks)await transaction(async q=>{
  const candidate=(await q("SELECT * FROM business_tasks WHERE id=$1 AND user_id=$2 AND status='assigned'",[item.id,userId]))[0];
  if(!candidate)return;
  const c=candidate.company_id?await initialize(q,userId,candidate.company_id):null;
  const t=(await q("SELECT * FROM business_tasks WHERE id=$1 AND user_id=$2 AND status='assigned' FOR UPDATE",[item.id,userId]))[0];
  if(!t)return;
  const person=(await q("SELECT name,title FROM contacts WHERE id=$1 AND user_id=$2 AND kind='internal' FOR SHARE",[t.assignee_id,userId]))[0];
  if(!person||!canAssignTask(t.task_type,person.title))return;
  // Reports are written for a person to read: plain lines, no JSON dumps.
  let lines=[reportHeader({preparedBy:person.name,role:person.title,instructions:t.detail})];
  if(t.task_type==='financial-review'){
   const figures=await totals(q,userId,c.id);
   // Payroll is part of any finance review: the last few runs, and who was paid in the latest.
   const payroll=await q('SELECT id,period_month,total,employee_count FROM payroll_runs WHERE user_id=$1 AND company_id=$2 ORDER BY period_month DESC LIMIT 3',[userId,c.id]);
   const payslips=payroll.length?await q('SELECT employee_name,job_title,gross_pay FROM payroll_items WHERE user_id=$1 AND payroll_run_id=$2 ORDER BY gross_pay DESC',[userId,payroll[0].id]):[];
   lines.push('Company: '+c.name,'Cash: '+money(figures.cash),'Recorded revenue: '+money(figures.revenue),'Recorded expenses: '+money(figures.expenses),
    'Payroll runs ('+payroll.length+'):\n'+formatRecords(payroll.map(({id,...rest})=>rest),'No payroll has been run yet.'),
    'Latest payslips:\n'+formatRecords(payslips,'None.'),
    'Note: opening capital is not revenue, and this is a snapshot of the books, not an audited forecast.');
  }else if(t.task_type==='contract-review'){
   const contracts=await q('SELECT title,counterparty,value,status,terms,created_at FROM business_contracts WHERE user_id=$1 AND company_id=$2 ORDER BY created_at DESC LIMIT 50',[userId,c.id]);
   lines.push('Company: '+c.name,'Contracts I reviewed ('+contracts.length+'):\n'+formatRecords(contracts,'There are no contracts on record for this company.'));
  }else if(t.task_type==='investigation-review'){
   const cases=await q("SELECT id,title,allegation,severity,status,finding FROM investigation_cases WHERE user_id=$1 AND status IN ('open','in-review') ORDER BY opened_at",[userId]);
   const evidence=cases.length?await q('SELECT case_id,evidence_type,description,source_reference,confidence FROM investigation_evidence WHERE user_id=$1 AND case_id=ANY($2::uuid[]) ORDER BY created_at',[userId,cases.map(x=>x.id)]):[];
   lines.push('Open cases ('+cases.length+'):\n'+formatRecords(cases.map(({id,...rest})=>rest),'There are no open cases.'),'Evidence on file ('+evidence.length+'):\n'+formatRecords(evidence.map(({case_id,...rest})=>rest),'No evidence has been logged yet.'),'Please read allegations as allegations, not findings. I have not made an independent determination here.');
  }else if(t.task_type==='employee-review'){
   const staff=await q('SELECT p.name,e.job_title,e.annual_salary,e.salary_basis,e.status,e.hired_at,e.terminated_at FROM employment_records e JOIN contacts p ON p.id=e.contact_id AND p.user_id=e.user_id WHERE e.user_id=$1 AND ($2::uuid IS NULL OR e.company_id=$2) ORDER BY e.status,p.name',[userId,c?.id||null]);
   lines.push('Staff on record ('+staff.length+'):\n'+formatRecords(staff,'No employment records yet.'),'Where the salary basis says opening assumption, that is a starting estimate rather than confirmed payroll history.');
  }else if(t.task_type==='portfolio-review'){
   // The same live figures as the Portfolio app, so the report and the screen agree.
   const companies=(await companyStatementRows(q,userId)).map(c=>({name:c.name,sector:c.sector,valuation:c.valuation,
    yearly_sales_pace:c.sales_pace,annual_sales_assumption:c.annual_sales_assumption,cash:c.cash,revenue:c.revenue,expenses:c.expenses}));
   lines.push('Portfolio:\n'+formatRecords(companies,'No active companies.'),'Note: valuation is estimated from the recent sales pace and cash built since the start; annual sales assumptions are the starting planning figures, not recorded revenue.');
  }else if(t.task_type==='meeting-preparation'||t.task_type==='prepare-briefing'){
   const meetings=await q("SELECT title,start_at,status FROM meetings WHERE user_id=$1 AND status<>'concluded' ORDER BY start_at LIMIT 20",[userId]);
   const threads=await q(`SELECT title,summary,priority,status,updated_at FROM threads WHERE user_id=$1 AND status='open' AND ${CHAIRMAN_MATTERS} ORDER BY CASE priority WHEN 'high' THEN 0 ELSE 1 END,updated_at DESC LIMIT 30`,[userId]);
   const events=await q('SELECT title,body,created_at FROM events WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20',[userId]);
   lines.push('Coming up:\n'+formatRecords(meetings,'No meetings scheduled.'),'Open matters:\n'+formatRecords(threads,'Nothing open.'),'Recent developments:\n'+formatRecords(events,'Nothing new recorded.'));
  }else return;
  const documentId=uid(),report=lines.join('\n\n');
  await q('INSERT INTO documents(id,user_id,world_id,contact_id,title,kind,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[documentId,userId,t.world_id,t.assignee_id,t.title,t.task_type,report]);
  await q("UPDATE business_tasks SET status='completed',completed_at=now(),outcome=$2,outcome_document_id=$3 WHERE id=$1",[t.id,'Evidence-backed report filed in Documents.',documentId]);
  await q('INSERT INTO events(id,user_id,world_id,contact_id,kind,title,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[uid(),userId,t.world_id,t.assignee_id,'task-completed',t.title,'An evidence-backed report was filed in Documents.']);
 });
}
