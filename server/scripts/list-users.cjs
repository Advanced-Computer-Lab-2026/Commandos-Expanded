const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');

// Load environment variables from the server directory
dotenv.config({ path: path.join(__dirname, '../.env') });

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/guc-scheduler';

async function listUsers() {
    try {
        await mongoose.connect(MONGO_URI);
        console.log(`Connected to MongoDB: ${MONGO_URI}\n`);

        // Define a simple schema to access the users collection
        const UserSchema = new mongoose.Schema({}, { strict: false });
        const User = mongoose.model('User', UserSchema, 'users');

        const users = await User.find({});

        // Required test accounts to check
        const testAccounts = [
            'dev.coordinator@guc.edu.eg',
            'dev.admin@guc.edu.eg',
            'dev.amira.hassan@student.guc.edu.eg',
            'dev.maya.saleh@student.guc.edu.eg',
            'dev.heba.essam@student.guc.edu.eg',
            'dev.rami.ayman@student.guc.edu.eg'
        ];

        const roleGroups = {};
        const foundTestAccounts = new Set();

        users.forEach(user => {
            const role = user.role || 'Unknown';
            if (!roleGroups[role]) roleGroups[role] = [];

            roleGroups[role].push({
                email: user.email,
                isActive: user.isActive !== undefined ? user.isActive : 'N/A',
                hasHash: !!user.password ? 'yes' : 'no'
            });

            if (testAccounts.includes(user.email)) {
                foundTestAccounts.add(user.email);
            }
        });

        // Print tables per role
        Object.keys(roleGroups).sort().forEach(role => {
            console.log(`Role: ${role}`);
            console.log('-------------------------------------------------------------------------------------------');
            console.log('Email                                      | isActive | HasHash');
            console.log('-------------------------------------------+----------+--------');

            roleGroups[role].forEach(u => {
                const email = (u.email || '').padEnd(40);
                const active = String(u.isActive).padEnd(8);
                const hash = u.hasHash.padEnd(6);
                console.log(`${email} | ${active} | ${hash}`);
            });
            console.log(`Total for ${role}: ${roleGroups[role].length}\n`);
        });

        // Print test account verification
        console.log('--- Test Account Verification ---');
        testAccounts.forEach(email => {
            const status = foundTestAccounts.has(email) ? '✅ FOUND' : '❌ MISSING';
            console.log(`${status} : ${email}`);
        });

    } catch (err) {
        console.error('Error listing users:', err);
    } finally {
        await mongoose.disconnect();
    }
}

listUsers();
