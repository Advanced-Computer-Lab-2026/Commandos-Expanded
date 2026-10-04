const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: './.env' });

async function resetPassword() {
  const email = 'dev.coordinator@guc.edu.eg';
  const newPassword = 'Password123';

  try {
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/guc-scheduler');
    console.log('Connected to MongoDB');

    // We need to find the User model. Since we are in a script, we'll use the raw collection
    // or try to find the model if we had it. Using the collection name 'users' is safest.
    const usersCollection = mongoose.connection.db.collection('users');

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    const result = await usersCollection.updateOne(
      { email: email },
      { $set: { password: hashedPassword } }
    );

    if (result.matchedCount === 0) {
      console.error(`❌ User with email ${email} not found.`);
    } else {
      console.log(`✅ Success! Password for ${email} has been reset to: ${newPassword}`);
    }
  } catch (err) {
    console.error('❌ Error resetting password:', err);
  } finally {
    await mongoose.disconnect();
  }
}

resetPassword();
