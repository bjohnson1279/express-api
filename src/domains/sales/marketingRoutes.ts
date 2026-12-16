import { FastifyPluginAsync } from 'fastify';
import { getCampaigns, getCampaign, createCampaign, scheduleFollowup } from './marketingController';

const routes: FastifyPluginAsync = async (fastify, opts) => {

fastify.get('/campaigns', getCampaigns);
fastify.get('/campaigns/:id', getCampaign);
fastify.post('/campaigns', createCampaign);
fastify.post('/followups', scheduleFollowup);

};

export default routes;
