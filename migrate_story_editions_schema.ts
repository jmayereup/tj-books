import { config } from 'dotenv';
import { resolve } from 'path';
import PocketBase from 'pocketbase';

config({ path: resolve(process.cwd(), '.env') });
config({ path: resolve(process.cwd(), '.env.local') });

const pbUrl =
  process.env.VITE_POCKETBASE_URL ||
  process.env.POCKETBASE_URL ||
  'http://127.0.0.1:8090';
const adminEmail = process.env.POCKETBASE_ADMIN_EMAIL;
const adminPassword = process.env.POCKETBASE_ADMIN_PASSWORD;

const pb = new PocketBase(pbUrl);

const NEW_FIELDS = [
  {
    name: 'sourceStoryId',
    type: 'text',
    required: false,
    presentable: false,
    primaryKey: false,
    hidden: false,
    autogeneratePattern: '',
  },
  {
    name: 'editionGroupId',
    type: 'text',
    required: false,
    presentable: false,
    primaryKey: false,
    hidden: false,
    autogeneratePattern: '',
  },
  {
    name: 'editionKey',
    type: 'text',
    required: false,
    presentable: false,
    primaryKey: false,
    hidden: false,
    autogeneratePattern: '',
  },
];

const EDITION_KEY_INDEX =
  "CREATE UNIQUE INDEX idx_stories_edition_key ON stories (editionKey) WHERE editionKey != ''";

async function main() {
  console.log(`Connecting to PocketBase at ${pbUrl}...`);
  console.log(`Authenticating as ${adminEmail}...`);

  try {
    if (typeof (pb as any).admins !== 'undefined') {
      try {
        await (pb as any).admins.authWithPassword(adminEmail, adminPassword);
      } catch {
        await pb
          .collection('_superusers')
          .authWithPassword(adminEmail, adminPassword);
      }
    } else {
      await pb
        .collection('_superusers')
        .authWithPassword(adminEmail, adminPassword);
    }
  } catch (err) {
    console.error('Superuser authentication failed:', err);
    process.exit(1);
  }

  console.log('Fetching stories collection schema...');
  const stories = await pb.collections.getOne('stories');

  const existingNames = new Set((stories.fields || []).map((f: any) => f.name));
  const fieldsToAdd = NEW_FIELDS.filter((f) => !existingNames.has(f.name));

  const currentIndexes: string[] = stories.indexes || [];
  const targetNormalized = EDITION_KEY_INDEX.replace(/\s+/g, ' ').toLowerCase();
  const hasEditionIndex = currentIndexes.some(
    (idx) => idx.replace(/\s+/g, ' ').toLowerCase() === targetNormalized,
  );

  if (fieldsToAdd.length === 0 && hasEditionIndex) {
    console.log(
      'All edition fields (sourceStoryId, editionGroupId, editionKey) and unique index already exist — skipping.',
    );
    return;
  }

  const updatePayload: Record<string, unknown> = {};
  if (fieldsToAdd.length > 0) {
    console.log(
      `Adding ${fieldsToAdd.length} field(s): ${fieldsToAdd.map((f) => f.name).join(', ')}`,
    );
    updatePayload.fields = [...(stories.fields || []), ...fieldsToAdd];
  }
  if (!hasEditionIndex) {
    console.log(`Adding unique partial index: ${EDITION_KEY_INDEX}`);
    updatePayload.indexes = [...currentIndexes, EDITION_KEY_INDEX];
  }

  await pb.collections.update(stories.id, updatePayload);
  console.log(
    'Successfully updated stories collection with edition fields and unique editionKey index!',
  );
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
