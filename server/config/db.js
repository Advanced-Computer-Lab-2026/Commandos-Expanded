import mongoose from "mongoose";
import dns from "dns";

const connectDB = async () => {
    try {
        dns.setServers(["8.8.8.8", "8.8.4.4"]);
        await mongoose.connect(process.env.MONGO_URI);
        console.log("MongoDB connected successfully");
    } catch (error) {
        console.error("MongoDB connection failed:", error.message);
        console.error("Error name:", error.name);
        process.exit(1);
    }
};

export default connectDB;