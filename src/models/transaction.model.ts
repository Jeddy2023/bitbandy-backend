import mongoose, { Document, Schema } from "mongoose";

export type TransactionStatus = "pending" | "paid" | "needs_refund";

/** One checkout. Saved before the buyer is sent to Paystack, so the webhook can check what was paid. */
export interface ITransaction extends Document {
  _id: mongoose.Types.ObjectId;
  reference: string;
  email: string;
  event: mongoose.Types.ObjectId;
  quantity: number;
  /** In kobo, as Paystack reports it. */
  amount: number;
  status: TransactionStatus;
}

const transactionSchema: Schema<ITransaction> = new Schema({
  reference: { type: String, required: true, unique: true },
  email: { type: String, required: true },
  event: { type: Schema.Types.ObjectId, ref: "Event", required: true },
  quantity: { type: Number, required: true },
  amount: { type: Number, required: true },
  status: { type: String, enum: ["pending", "paid", "needs_refund"], required: true, default: "pending" },
}, { timestamps: true });

export const Transaction = mongoose.model<ITransaction>("Transaction", transactionSchema);
