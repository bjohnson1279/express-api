import { FastifyPluginAsync } from 'fastify';
import { getAvailableSlots, createBooking, rescheduleBooking, cancelBooking } from './bookingController';

const routes: FastifyPluginAsync = async (fastify, opts) => {

fastify.get('/slots', getAvailableSlots);
fastify.post('/', createBooking);
fastify.post('/:jobId/reschedule', rescheduleBooking);
fastify.post('/:jobId/cancel', cancelBooking);

};

export default routes;
