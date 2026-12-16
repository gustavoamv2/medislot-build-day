// Solo para `npm run start:api`: reenvía el API real, sin mocks.
const target = process.env.MEDISLOT_API_URL ?? 'http://localhost:5000';
export default { '/api': { target, secure: false }, '/health': { target, secure: false } };
