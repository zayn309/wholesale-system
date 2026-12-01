/**
 * Creates an admin account. Used once on the real server, where there is no demo data.
 *
 *   npm run admin:create -- <username> "<full name>"
 *
 * Asks for the password without showing it. Refuses if the username is taken.
 */
import readline from "node:readline";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const USERNAME = /^[a-z0-9._-]{3,30}$/; // same rule as the Users screen
const MIN_PASSWORD = 8;

// One reader for the whole run. Lines are queued as they arrive, so answers that come
// in early (pasted, or piped in a script) aren't lost before the question is asked.
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
// Hide what is typed (the password). Questions are printed directly, around this.
(rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = () => {};
const lines: string[] = [];
let waiting: ((line: string | null) => void) | null = null;
let ended = false;
rl.on("line", (line) => (waiting ? (waiting(line), (waiting = null)) : lines.push(line)));
rl.on("close", () => {
  ended = true;
  waiting?.(null);
  waiting = null;
});

function askHidden(question: string): Promise<string> {
  process.stdout.write(question);
  return new Promise((resolve) => {
    const done = (line: string | null) => {
      process.stdout.write("\n");
      resolve(line ?? "");
    };
    if (lines.length) done(lines.shift()!);
    else if (ended) done(null);
    else waiting = done;
  });
}

async function main() {
  const [usernameArg, ...nameParts] = process.argv.slice(2);
  const username = (usernameArg ?? "").toLowerCase();
  const name = nameParts.join(" ").trim();
  if (!USERNAME.test(username) || !name) {
    console.error('Usage: npm run admin:create -- <username> "<full name>"');
    console.error("Username: 3-30 characters, lowercase letters, digits, . _ -");
    process.exit(1);
  }

  const db = new PrismaClient();
  try {
    if (await db.user.findUnique({ where: { username } })) {
      console.error(`The username "${username}" already exists. Pick another, or reset its password from the Users screen.`);
      process.exit(1);
    }
    const password = await askHidden(`Password for ${username} (min ${MIN_PASSWORD} characters): `);
    if (password.length < MIN_PASSWORD) {
      console.error(`Password too short: use at least ${MIN_PASSWORD} characters.`);
      process.exit(1);
    }
    if ((await askHidden("Type it again: ")) !== password) {
      console.error("The two passwords don't match. Nothing was created.");
      process.exit(1);
    }
    await db.user.create({
      data: { username, name, role: "ADMIN", passwordHash: await bcrypt.hash(password, 10) },
    });
    console.log(`Admin "${username}" created. Log in and add the other users from Settings → Users.`);
  } finally {
    rl.close();
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
