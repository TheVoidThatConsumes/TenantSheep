require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Org = require('./models/Org');
const Operator = require('./models/Operator');
const Campaign = require('./models/Campaign');

async function seed() {
  const uri = process.env.MONGO_URI || 'mongodb://mongo:27017/tenantsheep_distro';
  await mongoose.connect(uri);

  await Promise.all([
    Org.deleteMany({}), Operator.deleteMany({}), Campaign.deleteMany({}),
  ]);

  const [orgA, orgB] = await Org.create([{ name: 'Acme Media' }, { name: 'Borealis Co' }]);
  const passwordHash = await bcrypt.hash('Password123!', 10);

  // Two operator roles per tenant, plus one legacy account with a plaintext
  // password that the operator-injection login route can be tricked into
  // returning without knowing the password.
  await Operator.create([
    { email: 'alice@acme.test', passwordHash, orgId: orgA._id, role: 'operator' },
    { email: 'ada@acme.test', passwordHash, orgId: orgA._id, role: 'admin' },
    {
      email: 'legacy@acme.test', passwordHash, password: 'Legacy123!',
      orgId: orgA._id, role: 'operator',
    },
    { email: 'bob@borealis.test', passwordHash, orgId: orgB._id, role: 'operator' },
    { email: 'bjorn@borealis.test', passwordHash, orgId: orgB._id, role: 'admin' },
  ]);

  await Campaign.create([
    {
      name: 'Q4 Product Launch -- Social Push',
      description: 'Multi-channel social push for the Q4 launch video.',
      orgId: orgA._id, status: 'active', channel: 'social', sourceProjectId: '1',
    },
    {
      name: 'Holiday Email Sequence -- Wave 1',
      description: 'First send of the five-email holiday sequence.',
      orgId: orgA._id, status: 'draft', channel: 'email', sourceProjectId: '2',
    },
    {
      name: 'Spring Collection -- Influencer Drop',
      description: 'Influencer seeding ahead of the spring collection launch.',
      orgId: orgB._id, status: 'active', channel: 'social', sourceProjectId: '4',
    },
  ]);

  console.log('Seeded secondary-api. Logins:');
  console.log('  alice@acme.test / Password123!  (Acme Media, operator)');
  console.log('  ada@acme.test   / Password123!  (Acme Media, admin)');
  console.log('  legacy@acme.test / Legacy123!   (Acme Media, legacy)');
  console.log('  bob@borealis.test / Password123! (Borealis Co, operator)');
  console.log('  bjorn@borealis.test / Password123! (Borealis Co, admin)');
  await mongoose.disconnect();
}

seed().catch((e) => { console.error(e); process.exit(1); });
