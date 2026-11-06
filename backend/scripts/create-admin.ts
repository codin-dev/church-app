import { pool } from '../src/config/database';
import bcrypt from 'bcrypt';

const seedAdmin = async (email: string, password: string) => {
  console.log('Seeding admin user...');

  const hashedPassword = await bcrypt.hash(password, 10);

  try {
    const userResult = await pool.query(
      `INSERT INTO users (email, password, is_active)
       VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING
       RETURNING id`,
      [email, hashedPassword, true]
    );

    if (userResult.rows.length === 0) {
      console.log('Admin user already exists');
      const existingUser = await pool.query(
        'SELECT id FROM users WHERE email = $1',
        [email]
      );
      const userId = existingUser.rows[0].id;

      await assignAdminRole(userId);
      return;
    }

    const userId = userResult.rows[0].id;
    console.log(`Admin user created with ID: ${userId}`);

    await assignAdminRole(userId);

    console.log('\n✓ Seeding completed successfully!');
    console.log('\nAdmin credentials:');
    const maskedEmail = email && email.length > 6
      ? `${email.slice(0, 3)}****${email.slice(-3)}`
      : 'N/A';
    console.log(`Email: ${maskedEmail} (from ADMIN_EMAIL env)`);
  
    // Avoid printing the plain password in logs. Print a masked version instead.
    const maskedPassword = password ? `${password[0]}****${password[password.length - 1]}` : 'N/A';
    console.log(`Password: ${maskedPassword} (from ADMIN_PASSWORD env)`);

    console.log('\n⚠️  IMPORTANT: Change the password after first login!');
  } catch (error) {
    console.error('Seeding failed:', error);
    throw error;
  } finally {
    await pool.end();
  }
};

const assignAdminRole = async (userId: number) => {
  const roleResult = await pool.query(
    'SELECT id FROM roles WHERE name = $1',
    ['admin']
  );

  if (roleResult.rows.length === 0) {
    throw new Error('Admin role not found. Run migrations first!');
  }

  const roleId = roleResult.rows[0].id;

  await pool.query(
    `INSERT INTO user_roles (user_id, role_id)
     VALUES ($1, $2)
     ON CONFLICT (user_id, role_id) DO NOTHING`,
    [userId, roleId]
  );

  console.log('Admin role assigned');
};

// Read admin password from environment variable.
const envPassword = process.env.ADMIN_PASSWORD;
const envAdminEmail = process.env.ADMIN_EMAIL;

if (!envAdminEmail) {
  console.error('Environment variable ADMIN_EMAIL is not set. Aborting.');
  process.exit(1);
}

if (!envPassword) {
  console.error('Environment variable ADMIN_PASSWORD is not set. Aborting.');
  process.exit(1);
}

seedAdmin(envAdminEmail, envPassword).catch(error => {
  console.error('Seed script failed:', error);
  process.exit(1);
});
