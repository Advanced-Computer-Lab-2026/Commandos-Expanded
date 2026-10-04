const mongoose = require('mongoose');
require('dotenv').config();

async function checkUsers() {
    const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/guc-scheduler';

    try {
        await mongoose.connect(uri);
        console.log(`Connected to MongoDB at: ${uri}`);

        const User = mongoose.model('User', new mongoose.Schema({}, { strict: false }), 'users');
        const users = await User.find({});

        console.log(`\nTotal users count: ${users.length}`);
        console.log('--------------------------------------------------------------------------------');
        console.log('Email | Role | isActive | PasswordHashExists');
        console.log('--------------------------------------------------------------------------------');

        users.forEach(user => {
            console.log(`${user.email || 'N/A'} | ${user.role || 'N/A'} | ${user.isActive !== undefined ? user.isActive : 'N/A'} | ${!!user.password || !!user.passwordHash}`);
        });

        const coordinator = users.find(u => u.email === 'dev.coordinator@guc.edu.eg');
        console.log('--------------------------------------------------------------------------------');
        console.log(`Coordinator 'dev.coordinator@guc.edu.eg' exists: ${!!coordinator}`);
        if (coordinator) {
            console.log(`Coordinator details: Role=${coordinator.role}, isActive=${coordinator.isActive}`);
        }

    } catch (error) {
        console.error('Error connecting or querying MongoDB:', error);
    } finally {
        await mongoose.disconnect();
        console.log('\nDisconnected from MongoDB.');
    }
}

checkUsers();
