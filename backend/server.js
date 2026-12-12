const express = require("express");
const connectDB = require("./db");
const Hazard = require("./models/Hazard");
const User = require("./models/User");
const upload = require("./middleware/upload");
const requireAuth = require("./middleware/auth");
const { hashPassword, verifyPassword, signToken } = require("./utils/auth");
const multer = require("multer");
const cors = require("cors");

const app = express();
app.use(cors());

const PORT = 5000;
connectDB();

// Temporary hazard data
let hazards = [
    {
        id: 1,
        title: "Damaged Road",
        location: "Kochi"
    },
    {
        id: 2,
        title: "Waterlogging",
        location: "Thrissur"
    }
];

app.use(express.json());
app.use("/uploads", express.static("uploads"));

app.get("/", (req, res) => {
    res.send("Welcome to SafeRoute Backend!");
});

app.get("/about", (req, res) => {
    res.send("About SafeRoute");
});

app.post("/test", (req, res) => {
    console.log(req.body);

    res.send("Data received successfully!");
});

app.put("/test", (req, res) => {
    console.log(req.body);
    res.send("Data updated successfully!");
});

app.delete("/test", (req, res) => {
    res.send("Data deleted successfully!");
});

function serializeUser(user) {
    return {
        id: user._id.toString(),
        name: user.name,
        email: user.email
    };
}

app.post("/api/auth/register", async (req, res) => {
    try {
        const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
        const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
        const password = typeof req.body.password === "string" ? req.body.password : "";

        if (name.length < 2) {
            return res.status(400).json({
                message: "Validation failed",
                error: "Name must be at least 2 characters."
            });
        }
        if (!email) {
            return res.status(400).json({
                message: "Validation failed",
                error: "Email is required."
            });
        }
        if (password.length < 6) {
            return res.status(400).json({
                message: "Validation failed",
                error: "Password must be at least 6 characters."
            });
        }

        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(409).json({
                message: "Account already exists",
                error: "An account with this email already exists."
            });
        }

        const user = await User.create({
            name,
            email,
            passwordHash: hashPassword(password)
        });

        const token = signToken({ sub: user._id.toString(), email: user.email });
        res.status(201).json({
            message: "Account created successfully.",
            token,
            user: serializeUser(user)
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                message: "Account already exists",
                error: "An account with this email already exists."
            });
        }
        if (error.name === "ValidationError") {
            return res.status(400).json({
                message: "Validation failed",
                error: error.message
            });
        }
        res.status(500).json({
            message: "Error creating account",
            error: error.message
        });
    }
});

app.post("/api/auth/login", async (req, res) => {
    try {
        const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
        const password = typeof req.body.password === "string" ? req.body.password : "";

        if (!email || !password) {
            return res.status(400).json({
                message: "Validation failed",
                error: "Email and password are required."
            });
        }

        const user = await User.findOne({ email });
        if (!user || !verifyPassword(password, user.passwordHash)) {
            return res.status(401).json({
                message: "Invalid credentials",
                error: "Invalid email or password."
            });
        }

        const token = signToken({ sub: user._id.toString(), email: user.email });
        res.status(200).json({
            message: "Logged in successfully.",
            token,
            user: serializeUser(user)
        });
    } catch (error) {
        res.status(500).json({
            message: "Error logging in",
            error: error.message
        });
    }
});

app.get("/api/auth/me", requireAuth, (req, res) => {
    res.status(200).json({
        user: serializeUser(req.user)
    });
});

app.post("/api/auth/logout", (req, res) => {
    res.status(200).json({
        message: "Logged out successfully."
    });
});

app.get("/api/hazards", requireAuth, async (req, res) => {
    try {
        const filter = {};

        if (req.query.category) {
            filter.category = req.query.category;
        }

        if (req.query.severity) {
            filter.severity = req.query.severity;
        }

        if (req.query.location) {
            filter.location = req.query.location;
        }

        if (req.query.search) {
            filter.title = {
                $regex: req.query.search,
                $options: "i"
            };
        }

        let sortOption = {};

        if (req.query.sort === "newest") {
            sortOption = { createdAt: -1 };
        } else if (req.query.sort === "oldest") {
            sortOption = { createdAt: 1 };
        }

        const page = Number(req.query.page) || 1;
        const limit = 5;

        const skip = (page - 1) * limit;

        const hazardsList = await Hazard.find(filter)
            .sort(sortOption)
            .skip(skip)
            .limit(limit);

        const totalHazards = await Hazard.countDocuments(filter);
        const totalPages = Math.ceil(totalHazards / limit);

        res.status(200).json({
            message: "Hazards fetched successfully",
            currentPage: page,
            totalPages,
            totalHazards,
            hazards: hazardsList
        });

    } catch (error) {
        res.status(500).json({
            message: "Error fetching hazards",
            error: error.message
        });
    }
});

app.get("/api/hazards/:id", requireAuth, async (req, res) => {
    try {
        const hazard = await Hazard.findById(req.params.id);

        if (!hazard) {
            return res.status(404).json({
                message: "Hazard not found"
            });
        }

        res.status(200).json({
            message: "Hazard found successfully",
            hazard
        });

    } catch (error) {
        res.status(500).json({
            message: "Error fetching hazard",
            error: error.message
        });
    }
});

function parseCoordinate(value, { allowNull = false } = {}) {
    if (value === undefined || value === "") {
        return allowNull ? null : undefined;
    }
    if (value === null) {
        return allowNull ? null : undefined;
    }
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
        const error = new Error("Invalid coordinate value");
        error.name = "ValidationError";
        throw error;
    }
    return parsed;
}

app.post("/api/hazards", requireAuth, upload.single("image"), async (req, res) => {
    console.log("NEW MONGODB POST ROUTE RUNNING");

    try {
        const latitude = parseCoordinate(req.body.latitude);
        const longitude = parseCoordinate(req.body.longitude);

        const newHazard = await Hazard.create({
            title: req.body.title,
            category: req.body.category,
            severity: req.body.severity,
            location: req.body.location,
            description: req.body.description,
            latitude,
            longitude,
            image: req.file ? req.file.path : "",
            createdBy: req.user._id,
            createdByName: req.user.name
        });

        res.status(201).json({
            message: "Hazard created successfully!",
            hazard: newHazard
        });

    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({
                message: "Validation failed",
                error: error.message
            });
        }

        res.status(500).json({
            message: "Error creating hazard",
            error: error.message
        });
    }
});

app.put("/api/hazards/:id", requireAuth, async (req, res) => {
    try {
        const hazard = await Hazard.findById(req.params.id);
        if (!hazard) {
            return res.status(404).json({
                message: "Hazard not found"
            });
        }

        if (!hazard.createdBy || hazard.createdBy.toString() !== req.user._id.toString()) {
            return res.status(403).json({
                message: "Forbidden",
                error: "You can only edit reports you created."
            });
        }

        const latitude = parseCoordinate(req.body.latitude, { allowNull: true });
        const longitude = parseCoordinate(req.body.longitude, { allowNull: true });

        hazard.title = req.body.title;
        hazard.category = req.body.category;
        hazard.severity = req.body.severity;
        hazard.location = req.body.location;
        hazard.description = req.body.description;
        hazard.latitude = latitude;
        hazard.longitude = longitude;

        const updatedHazard = await hazard.save();

        res.json({
            message: "Hazard updated successfully!",
            hazard: updatedHazard
        });

    } catch (error) {
        if (error.name === "ValidationError") {
            return res.status(400).json({
                message: "Validation failed",
                error: error.message
            });
        }

        res.status(500).json({
            message: "Error updating hazard",
            error: error.message
        });
    }
});

app.patch("/api/hazards/:id/status", requireAuth, async (req, res) => {
    try {
        const allowedStatuses = ["Pending", "Verified", "Resolved"];
        if (!allowedStatuses.includes(req.body.status)) {
            return res.status(400).json({
                message: "Invalid status",
                error: "Status must be Pending, Verified, or Resolved."
            });
        }

        const updatedHazard = await Hazard.findByIdAndUpdate(
            req.params.id,
            { status: req.body.status },
            { new: true, runValidators: true }
        );

        if (!updatedHazard) {
            return res.status(404).json({
                message: "Hazard not found"
            });
        }

        res.status(200).json({
            message: "Hazard status updated successfully",
            hazard: updatedHazard
        });

    } catch (error) {
        res.status(500).json({
            message: "Error updating hazard status",
            error: error.message
        });
    }
});

app.patch("/api/hazards/:id/confirm", requireAuth, async (req, res) => {
    try {
        const updatedHazard = await Hazard.findOneAndUpdate(
            {
                _id: req.params.id,
                status: "Pending",
                confirmedBy: { $ne: req.user._id }
            },
            {
                $inc: { confirmations: 1 },
                $addToSet: { confirmedBy: req.user._id }
            },
            { new: true }
        );

        if (!updatedHazard) {
            const existing = await Hazard.findById(req.params.id);
            if (!existing) {
                return res.status(404).json({
                    message: "Hazard not found"
                });
            }
            if (existing.status !== "Pending") {
                return res.status(400).json({
                    message: "Cannot confirm hazard",
                    error: "Only pending hazards can be confirmed."
                });
            }
            return res.status(400).json({
                message: "Already confirmed",
                error: "You have already confirmed this report."
            });
        }

        res.status(200).json({
            message: "Hazard confirmed successfully",
            hazard: updatedHazard
        });

    } catch (error) {
        res.status(500).json({
            message: "Error confirming hazard",
            error: error.message
        });
    }
});

app.delete("/api/hazards/:id", requireAuth, async (req, res) => {
    try {
        const hazard = await Hazard.findById(req.params.id);

        if (!hazard) {
            return res.status(404).json({
                message: "Hazard not found"
            });
        }

        if (!hazard.createdBy || hazard.createdBy.toString() !== req.user._id.toString()) {
            return res.status(403).json({
                message: "Forbidden",
                error: "You can only delete reports you created."
            });
        }

        await hazard.deleteOne();

        res.status(200).json({
            message: "Hazard deleted successfully",
            hazard
        });

    } catch (error) {
        res.status(500).json({
            message: "Error deleting hazard",
            error: error.message
        });
    }
});

app.use("/api", (req, res) => {
    res.status(404).json({
        message: "API route not found",
        error: `Cannot ${req.method} ${req.originalUrl}`
    });
});

app.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) {
        if (error.code === "LIMIT_FILE_SIZE") {
            return res.status(400).json({
                message: "Image upload failed",
                error: "Image must be 2MB or smaller."
            });
        }
    }

    if (error.message === "Only image files are allowed!") {
        return res.status(400).json({
            message: "Invalid file type",
            error: "Only image files are allowed!"
        });
    }

    next(error);
});

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
