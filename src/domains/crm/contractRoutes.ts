import { FastifyPluginAsync } from 'fastify';
import { getContracts, createContract } from './contractController';

const routes: FastifyPluginAsync = async (fastify, opts) => {

fastify.get('/', getContracts);
fastify.post('/', createContract);

};

export default routes;
