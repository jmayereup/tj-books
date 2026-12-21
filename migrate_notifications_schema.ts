/**
 * Migration script: sets up notificationPrefs on users, notifiedAt on stories,
 * and creates the push_subscriptions collection in PocketBase.
 *
 * Idempotent: safe to re-run.
 *
 * Usage: npm run migrate:notifications-schema
 */

import { resolve } from 'node:path';
import { config } from 'dotenv';
import PocketBaseClass from 'pocketbase';

const PocketBase = (PocketBaseClass as any).default || PocketBaseClass;

config({ path: resolve(process.cwd(), '.env') });
config({ path: resolve(process.cwd(), '.env.local') });

const url = process.env.VITE_POCKETBASE_URL || process.env.POCKETBASE_URL;
const adminEmail = process.env.POCKETBASE_ADMIN_EMAIL;
const adminPassword = process.env.POCKETBASE_ADMIN_PASSWORD;

if (!url || !adminEmail || !adminPassword) {
  console.error(
    'Missing required environment variables (VITE_POCKETBASE_URL, POCKETBASE_ADMIN_EMAIL, POCKETBASE_ADMIN_PASSWORD).',
  );
  process.exit(1);
}

const pb = new PocketBase(url);

async function authenticateAdmin() {
  console.log(`Authenticating as ${adminEmail}...`);
  if (typeof (pb as any).admins !== 'undefined') {
    try {
      await (pb as any).admins.authWithPassword(adminEmail, adminPassword);
      return;
    } catch {
      // Fallback to _superusers on PocketBase v0.23+
    }
  }
  await pb
    .collection('_superusers')
    .authWithPassword(adminEmail, adminPassword);
}

async function ensureCollectionField(
  collectionName: string,
  fieldDef: Record<string, any>,
) {
  const collection = await pb.collections.getOne(collectionName);
  const existingNames = new Set(
    (collection.fields || []).map((f: any) => f.name),
  );
  if (existingNames.has(fieldDef.name)) {
    console.log(
      `Field "${fieldDef.name}" already exists on "${collectionName}" — skipping.`,
    );
    return collection;
  }

  console.log(`Adding "${fieldDef.name}" field to "${collectionName}"...`);
  const updated = await pb.collections.update(collection.id, {
    fields: [...(collection.fields || []), fieldDef],
  });
  console.log(`Successfully added "${fieldDef.name}" to "${collectionName}".`);
  return updated;
}

async function main() {
  await authenticateAdmin();

  // 1. Ensure users.notificationPrefs (json, optional)
  const usersCol = await ensureCollectionField('users', {
    name: 'notificationPrefs',
    type: 'json',
    required: false,
    presentable: false,
    hidden: false,
  });

  // 2. Ensure stories.notifiedAt (text, optional)
  await ensureCollectionField('stories', {
    name: 'notifiedAt',
    type: 'text',
    required: false,
    presentable: false,
    primaryKey: false,
    hidden: false,
    autogeneratePattern: '',
  });

  // 3. Create or update push_subscriptions collection
  let existingPushCol: any = null;
  try {
    existingPushCol = await pb.collections.getOne('push_subscriptions');
    console.log(
      `Found existing push_subscriptions collection (ID: ${existingPushCol.id})`,
    );
  } catch {
    console.log(
      'push_subscriptions collection does not exist yet. Creating...',
    );
  }

  const fields = [
    {
      name: 'user',
      type: 'relation',
      required: true,
      collectionId: usersCol.id,
      cascadeDelete: true,
      maxSelect: 1,
    },
    { name: 'endpoint', type: 'text', required: true },
    { name: 'p256dh', type: 'text', required: true },
    { name: 'auth', type: 'text', required: true },
    { name: 'userAgent', type: 'text', required: false },
    {
      name: 'created',
      type: 'autodate',
      onCreate: true,
      onUpdate: false,
    },
    {
      name: 'updated',
      type: 'autodate',
      onCreate: true,
      onUpdate: true,
    },
  ];

  const indexes = [
    'CREATE UNIQUE INDEX idx_push_subscriptions_endpoint ON push_subscriptions (endpoint)',
  ];

  const rules = {
    listRule: 'user = @request.auth.id || @request.auth.isAdmin = true',
    viewRule: 'user = @request.auth.id || @request.auth.isAdmin = true',
    createRule: 'user = @request.auth.id || @request.auth.isAdmin = true',
    updateRule: 'user = @request.auth.id || @request.auth.isAdmin = true',
    deleteRule: 'user = @request.auth.id || @request.auth.isAdmin = true',
  };

  if (!existingPushCol) {
    const created = await pb.collections.create({
      name: 'push_subscriptions',
      type: 'base',
      system: false,
      fields,
      indexes,
      ...rules,
    });
    console.log(
      'Successfully created push_subscriptions collection with ID:',
      created.id,
    );
  } else {
    console.log('Updating push_subscriptions collection schema and rules...');
    const updated = await pb.collections.update(existingPushCol.id, {
      fields,
      indexes,
      ...rules,
    });
    console.log(
      'Successfully updated push_subscriptions collection ID:',
      updated.id,
    );
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
