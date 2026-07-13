import { createClient } from "@supabase/supabase-js";

const PROJECT_URL =
  process.env.SUPABASE_URL ?? "https://uqidwotiiapdxhoqeldc.supabase.co";
const SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? "testsuperbase";

const DEMO_USERS = [
  { email: "superadmin@seedlore.demo", name: "Aarav Sen" },
  { email: "admin@seedlore.demo", name: "Meera Iyer" },
  { email: "trainer1@seedlore.demo", name: "Rohan Das" },
  { email: "trainer2@seedlore.demo", name: "Nisha Roy" },
  { email: "management.patha@school.demo", name: "Ananya Bose" },
  { email: "committee.patha@school.demo", name: "Sujit Ghosh" },
  { email: "teacher1.patha@school.demo", name: "Madhumita Pal" },
  { email: "teacher2.patha@school.demo", name: "Arindam Dey" },
  { email: "teacher3.patha@school.demo", name: "Soma Nandi" },
  { email: "management.sunrise@school.demo", name: "Priya Menon" },
  { email: "committee.sunrise@school.demo", name: "Vikram Rao" },
  { email: "teacher1.sunrise@school.demo", name: "Lakshmi Nair" },
  { email: "teacher2.sunrise@school.demo", name: "Debashish Kar" },
  { email: "teacher3.sunrise@school.demo", name: "Farah Khan" },
];

if (!SECRET_KEY) {
  console.error(
    "Missing SUPABASE_SECRET_KEY (or legacy SUPABASE_SERVICE_ROLE_KEY). " +
      "Set it only in the current terminal session, then run this command again.",
  );
  process.exit(1);
}

if (DEMO_PASSWORD.length < 6) {
  console.error("DEMO_PASSWORD must contain at least 6 characters.");
  process.exit(1);
}

const supabase = createClient(PROJECT_URL, SECRET_KEY, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
});

async function loadExistingUsers() {
  const users = [];
  let page = 1;

  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage: 100,
    });
    if (error) throw error;

    users.push(...data.users);
    if (data.users.length < 100) return users;
    page += 1;
  }
}

async function provisionUsers() {
  const existingUsers = await loadExistingUsers();
  const byEmail = new Map(
    existingUsers
      .filter((user) => user.email)
      .map((user) => [user.email.toLowerCase(), user]),
  );

  for (const demoUser of DEMO_USERS) {
    const existing = byEmail.get(demoUser.email);

    if (existing) {
      const { error } = await supabase.auth.admin.updateUserById(existing.id, {
        password: DEMO_PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: demoUser.name, demo_account: true },
      });
      if (error) throw new Error(`${demoUser.email}: ${error.message}`);
      console.log(`updated  ${demoUser.email}`);
      continue;
    }

    const { data, error } = await supabase.auth.admin.createUser({
      email: demoUser.email,
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: demoUser.name, demo_account: true },
    });
    if (error) throw new Error(`${demoUser.email}: ${error.message}`);

    byEmail.set(demoUser.email, data.user);
    console.log(`created  ${demoUser.email}`);
  }
}

async function verifyProfileLinks() {
  const demoEmails = DEMO_USERS.map(({ email }) => email);
  const { data, error } = await supabase
    .from("profiles")
    .select("email, status, auth_user_id")
    .in("email", demoEmails)
    .order("email");

  if (error) throw error;

  const profilesByEmail = new Map(data.map((profile) => [profile.email, profile]));
  const failures = DEMO_USERS.filter(({ email }) => {
    const profile = profilesByEmail.get(email);
    return !profile || profile.status !== "active" || !profile.auth_user_id;
  });

  if (failures.length > 0) {
    throw new Error(
      `Auth users were created, but these profiles were not linked: ${failures
        .map(({ email }) => email)
        .join(", ")}`,
    );
  }

  console.log(`\nVerified ${data.length} active profile/Auth links.`);
}

try {
  console.log(`Provisioning ${DEMO_USERS.length} demo users in ${PROJECT_URL}...\n`);
  await provisionUsers();
  await verifyProfileLinks();
  console.log("Demo-user provisioning completed successfully.");
} catch (error) {
  console.error(`\nProvisioning failed: ${error.message}`);
  process.exit(1);
}
