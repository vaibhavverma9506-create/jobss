import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },
    passwordHash: {
      type: String,
      required: true
    },
    name: {
      type: String,
      required: true,
      default: 'Vaibhav Verma'
    },
    role: {
      type: String,
      enum: ['admin'],
      default: 'admin'
    },
    gmailConnected: {
      type: Boolean,
      default: false
    },
    gmailEmail: {
      type: String,
      default: ''
    },
    gmailOAuth: {
      encryptedAccessToken: { type: String, default: '' },
      encryptedRefreshToken: { type: String, default: '' },
      expiryDate: { type: Number, default: 0 },
      scope: { type: String, default: '' },
      connectedAt: { type: Date }
    },
    lastLoginAt: {
      type: Date
    }
  },
  { timestamps: true }
);

export const User = mongoose.models.User || mongoose.model('User', userSchema);
