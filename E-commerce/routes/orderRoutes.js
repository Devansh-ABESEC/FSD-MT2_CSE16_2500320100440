const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();

const Order = require("../models/Order");
const { VALID_ORDER_STATUSES } = require("../models/Order");
const Product = require("../models/Product");

/**
 * Create a lightweight error carrying an HTTP status code.
 */
function createHttpError(status, message) {
    const err = new Error(message);
    err.statusCode = status;
    return err;
}

/**
 * Validate quantity is a positive whole number.
 */
function validatePositiveInteger(quantity) {
    if (quantity === undefined || quantity === null || quantity === "") {
        return "Quantity is required";
    }
    if (typeof quantity !== "number" || !Number.isFinite(quantity)) {
        return "Quantity must be a valid number";
    }
    if (quantity <= 0) {
        return "Quantity must be greater than zero";
    }
    if (!Number.isInteger(quantity)) {
        return "Quantity must be a whole number";
    }
    return null;
}

/**
 * Validate and normalize requested order items, merging duplicate productIds
 * so cumulative quantities are checked accurately against available stock.
 */
function validateAndNormalizeProducts(products) {
    if (!Array.isArray(products) || products.length === 0) {
        return { error: "products must be a non-empty array" };
    }

    const mergedByProductId = new Map();

    for (let i = 0; i < products.length; i++) {
        const item = products[i];

        if (!item || typeof item !== "object") {
            return { error: `Item at index ${i} must be an object with productId and quantity` };
        }

        const { productId, quantity } = item;

        if (!productId) {
            return { error: `productId is required at index ${i}` };
        }

        if (!mongoose.Types.ObjectId.isValid(productId)) {
            return { error: `Invalid productId at index ${i}: ${productId}` };
        }

        const quantityError = validatePositiveInteger(quantity);
        if (quantityError) {
            return { error: `${quantityError} at index ${i}` };
        }

        const key = String(productId);
        mergedByProductId.set(key, (mergedByProductId.get(key) || 0) + quantity);
    }

    const normalizedItems = Array.from(mergedByProductId.entries()).map(([productId, quantity]) => ({
        productId,
        quantity
    }));

    return { items: normalizedItems };
}

/**
 * Verify stock, decrement product stock atomically, calculate totalAmount
 * from database prices, and create the Order document.
 * Runs inside a MongoDB session/transaction when provided.
 */
async function createOrderWithStockDeduction(userName, items, session) {
    const orderProducts = [];
    let totalAmount = 0;

    for (const item of items) {
        const query = Product.findById(item.productId);
        if (session) {
            query.session(session);
        }
        const product = await query;

        if (!product) {
            throw createHttpError(404, `Product not found: ${item.productId}`);
        }

        if (product.stock <= 0) {
            throw createHttpError(400, `Product '${product.productName}' is out of stock`);
        }

        if (item.quantity > product.stock) {
            throw createHttpError(
                400,
                `Insufficient stock for '${product.productName}'. Available: ${product.stock}, requested: ${item.quantity}`
            );
        }

        const updateOptions = { returnDocument: "after" };
        if (session) {
            updateOptions.session = session;
        }

        const updatedProduct = await Product.findOneAndUpdate(
            { _id: product._id, stock: { $gte: item.quantity } },
            { $inc: { stock: -item.quantity } },
            updateOptions
        );

        if (!updatedProduct) {
            throw createHttpError(400, `Insufficient stock for '${product.productName}'`);
        }

        orderProducts.push({
            productId: product._id,
            quantity: item.quantity,
            price: product.price
        });

        totalAmount += product.price * item.quantity;
    }

    const order = new Order({
        userName,
        products: orderProducts,
        totalAmount: Number(totalAmount.toFixed(2)),
        orderStatus: "Pending"
    });

    if (session) {
        return await order.save({ session });
    }
    return await order.save();
}

// 1. POST /api/orders - Place a new order
router.post("/", async (req, res) => {
    const { userName, products } = req.body || {};

    if (typeof userName !== "string" || !userName.trim()) {
        return res.status(400).json({ message: "userName is required" });
    }

    const validation = validateAndNormalizeProducts(products);
    if (validation.error) {
        return res.status(400).json({ message: validation.error });
    }

    const cleanUserName = userName.trim();
    const session = await mongoose.startSession();

    try {
        let savedOrder;

        try {
            session.startTransaction();
            savedOrder = await createOrderWithStockDeduction(cleanUserName, validation.items, session);
            await session.commitTransaction();
        } catch (txError) {
            if (session.inTransaction()) {
                await session.abortTransaction();
            }

            // Fallback only if MongoDB is a standalone instance without replica-set transaction support
            const isStandaloneTxUnsupported =
                txError.code === 20 ||
                (typeof txError.message === "string" &&
                    txError.message.includes("Transaction numbers are only allowed"));

            if (!isStandaloneTxUnsupported) {
                throw txError;
            }

            savedOrder = await createOrderWithStockDeduction(cleanUserName, validation.items, null);
        }

        return res.status(201).json({
            message: "Order placed successfully",
            order: savedOrder
        });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ message: error.message });
        }
        if (error.name === "ValidationError") {
            return res.status(400).json({ message: error.message });
        }
        return res.status(500).json({ message: error.message });
    } finally {
        await session.endSession();
    }
});

// 2. GET /api/orders - Retrieve all orders with populated product details
router.get("/", async (req, res) => {
    try {
        const orders = await Order.find()
            .populate("products.productId")
            .sort({ orderDate: -1 });

        res.status(200).json(orders);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// 3. GET /api/orders/:id - Retrieve a specific order by ID
router.get("/:id", async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: "Invalid order ID" });
        }

        const order = await Order.findById(req.params.id).populate("products.productId");

        if (!order) {
            return res.status(404).json({ message: "Order not found" });
        }

        res.status(200).json(order);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// 4. PUT /api/orders/:id/status - Update the status of an existing order
router.put("/:id/status", async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: "Invalid order ID" });
        }

        const { orderStatus } = req.body || {};

        if (typeof orderStatus !== "string" || !orderStatus.trim()) {
            return res.status(400).json({
                message: `orderStatus is required. Valid values: ${VALID_ORDER_STATUSES.join(", ")}`
            });
        }

        const cleanStatus = orderStatus.trim();
        if (!VALID_ORDER_STATUSES.includes(cleanStatus)) {
            return res.status(400).json({
                message: `Invalid orderStatus '${cleanStatus}'. Valid values: ${VALID_ORDER_STATUSES.join(", ")}`
            });
        }

        const updatedOrder = await Order.findByIdAndUpdate(
            req.params.id,
            { orderStatus: cleanStatus },
            { returnDocument: "after", runValidators: true }
        );

        if (!updatedOrder) {
            return res.status(404).json({ message: "Order not found" });
        }

        res.status(200).json({
            message: "Order status updated successfully",
            order: updatedOrder
        });
    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({ message: error.message });
        }
        res.status(500).json({ message: error.message });
    }
});

module.exports = router;
