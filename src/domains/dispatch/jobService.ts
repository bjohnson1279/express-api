import { sqlError } from '../../shared/sqlError';
import { callbackActor, CallbackError, CallbackActor } from '../crm/callbackService';
import { PrismaClient } from '../../shared/database';
import { queuePostServiceSurvey } from '../crm/postServiceSurvey';
const prisma = new PrismaClient();
export { callbackActor, CallbackError };
export function normalizeJobBody(body: Record<string, any> = {}) {
  const aliases: Record<string,string> = { jobIds:'job_ids',jobId:'job_id',startLat:'start_lat',startLng:'start_lng',tenantId:'tenant_id',customerId:'customer_id',propertyId:'property_id',technicianId:'technician_id',scheduledStart:'scheduled_start',scheduledEnd:'scheduled_end',contractId:'contract_id',activeOnly:'active_only',includeUnscheduled:'include_unscheduled' };
  return Object.fromEntries(Object.entries(body).map(([key,value])=>[aliases[key]||key,value]));
}
export async function jobCommand(actor: CallbackActor, action: string, body: Record<string, any> = {}) {
  try {
    const payload=JSON.stringify(normalizeJobBody(body));
    const rows = ['list','calendar'].includes(action)
      ? await prisma.$queryRaw<{result:any}[]>`SELECT job_page(${action}::text,${actor.tenantId}::uuid,${actor.id}::uuid,${payload}::jsonb) AS result`
      : await prisma.$queryRaw<{result:any}[]>`SELECT job_api(${action}::text,${actor.tenantId}::uuid,${actor.id}::uuid,${payload}::jsonb) AS result`;
    const result = rows[0].result;
    // Feature #20: a job that this call completed gets its post-service survey.
    if (['update','clock_out'].includes(action) && result?.status==='completed') await queuePostServiceSurvey(result.id);
    return result;
  } catch (error: any) {
    const code=sqlError(error).code;
    const status=({P0400:400,P0401:401,P0403:403,P0404:404,P0409:409} as Record<string,number>)[code] || (['22P02','22007','23502','23514'].includes(code)?400:500);
    throw new CallbackError(status,status===500?'Job operation failed':(sqlError(error).message||'Invalid job request').replace(/^ERROR:\s*/,''));
  }
}
export function camelJob(value: any): any {
  if (Array.isArray(value)) return value.map(camelJob);
  if (value && typeof value==='object') return Object.fromEntries(Object.entries(value).map(([k,v])=>[k.replace(/_([a-z])/g,(_,c)=>c.toUpperCase()),camelJob(v)]));
  return value;
}
export function jobCalendar(jobs: any[]) {
  return jobs.filter(j=>j.scheduled_start).map(j=>({
    id:j.id,title:`${j.purpose==='return_visit'?'Return visit: ':''}${j.customer.name} - ${j.property.address}`,
    start:j.scheduled_start,end:j.scheduled_end||new Date(new Date(j.scheduled_start).getTime()+3600000).toISOString(),
    status:j.status,color:({completed:'#10b981',invoiced:'#10b981',in_progress:'#f59e0b',cancelled:'#ef4444'} as Record<string,string>)[j.status]||'#3b82f6'
  }));
}

export function pageHeaders(page: any) {
  return {'Cache-Control':'no-store','X-Page-Limit':String(page.limit),'X-Has-More':String(page.has_more),'X-Next-Cursor':page.next_cursor || ''};
}
