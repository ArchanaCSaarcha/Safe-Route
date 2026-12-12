const mongoose = require("mongoose");


const hazardSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true,
        trim: true,
        minlength: 3
    },

    category: {
        type: String,
        required: true,
        enum: [
            "Road Damage",
            "Waterlogging",
            "Poor Street Lighting",
            "Fallen Trees",
            "Open Manholes"
        ]
    },

    severity: {
        type: String,
        required: true,
        enum: ["Low", "Medium", "High"]
    },

    location: {
        type: String,
        required: true,
        trim: true
    },

    description: {
        type: String,
        required: true,
        trim: true,
        minlength: 5
    },
    latitude: {
        type: Number,
        min: -90,
        max: 90
    },

    longitude: {
        type: Number,
        min: -180,
        max: 180
    },

    image: {
        type: String,
        default: ""
    },

    status: {
        type: String,
        enum: ["Pending", "Verified", "Resolved"],
        default: "Pending"
    },

    confirmations: {
        type: Number,
        default: 0
    },

    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null
    },

    createdByName: {
        type: String,
        trim: true,
        default: ""
    },

    confirmedBy: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
    }]

}, {
    timestamps: true
});

const Hazard = mongoose.model("Hazard", hazardSchema);
module.exports = Hazard;
