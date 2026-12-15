
const express = require("express");
const mongoose = require("mongoose");
require("dotenv").config();

const productRoutes = require("./routes/productRoutes");
const cartRoutes = require("./routes/cartRoutes");
const orderRoutes = require("./routes/orderRoutes");

const app = express();
const PORT = process.env.PORT || 3005;

// Middleware to parse incoming JSON request bodies
app.use(express.json());

// Handle invalid JSON syntax in request bodies
app.use((err, req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
        return res.status(400).json({ message: "Invalid JSON format in request body" });
    }
    next(err);
});

// Health-check / default route
app.get("/", (req, res) => {
    res.status(200).json({ message: "E-Commerce API Server is running" });
});

// Product management routes
app.use("/api/products", productRoutes);

// Shopping cart routes
app.use("/api/cart", cartRoutes);

// Order management routes
app.use("/api/orders", orderRoutes);

// Fallback for unknown routes
app.use((req, res) => {
    res.status(404).json({ message: "Route not found" });
});

// Connect to MongoDB first, then start the Express server
async function startServer() {
    try {
        if (!process.env.MONGO_URI) {
            throw new Error("MONGO_URI is not defined in .env");
        }

        await mongoose.connect(process.env.MONGO_URI);
        console.log("MongoDB connected successfully");

        app.listen(PORT, () => {
            console.log(`Server is running at http://localhost:${PORT}`);
        });
    } catch (error) {
        console.error("Failed to start server:", error.message);
        process.exit(1);
    }
}

startServer();
