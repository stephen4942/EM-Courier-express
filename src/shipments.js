import { getSupabaseClient } from "./supabase.js";

export const SHIPMENT_STATUSES = [
  "Shipment Created",
  "Picked Up",
  "In Transit",
  "Out for Delivery",
  "Delivered",
  "On Hold",
];

export function getStatusNotificationMessage(status, location) {
  const place = location?.trim() || "the current location";
  const messages = {
    "Shipment Created": "Your shipment has been created and is being prepared for pickup.",
    "Picked Up": `Your shipment has been picked up${location ? ` from ${place}` : ""} and is on its way.`,
    "In Transit": `Your shipment is in transit${location ? ` through ${place}` : ""}.`,
    "Out for Delivery": `Your shipment is out for delivery${location ? ` in ${place}` : ""}.`,
    Delivered: `Your shipment has been delivered${location ? ` to ${place}` : ""}.`,
    "On Hold": `Your shipment is temporarily on hold${location ? ` at ${place}` : ""}. We will share another update when its journey resumes.`,
  };
  return messages[status] || `Your shipment status has been updated to ${status}.`;
}

function throwSupabaseError(error) {
  if (error.code === "23505") {
    throw new Error("That tracking number is already in use. Please try again.");
  }
  if (error.code === "42501") {
    throw new Error("Your account does not have permission to perform this action.");
  }
  throw new Error(error.message || "The shipment request failed.");
}

function mapShipment(row) {
  return {
    id: row.id,
    trackingNumber: row.tracking_number,
    senderName: row.sender_name,
    senderPhone: row.sender_phone,
    senderAddress: row.sender_address,
    receiverName: row.receiver_name,
    receiverPhone: row.receiver_phone,
    receiverAddress: row.receiver_address,
    origin: row.origin,
    destination: row.destination,
    packageDescription: row.package_description,
    weight: Number(row.weight),
    shippingFee: Number(row.shipping_fee),
    currentStatus: row.current_status,
    shipmentDate: row.shipment_date,
    estimatedDelivery: row.estimated_delivery_date,
    createdAt: row.created_at,
    timeline: Array.isArray(row.timeline) ? row.timeline : [],
  };
}

function mapShipmentForm(values) {
  return {
    sender_name: values.senderName.trim(),
    sender_phone: values.senderPhone.trim(),
    sender_address: values.senderAddress.trim(),
    receiver_name: values.receiverName.trim(),
    receiver_phone: values.receiverPhone.trim(),
    receiver_address: values.receiverAddress.trim(),
    origin: values.origin.trim(),
    destination: values.destination.trim(),
    package_description: values.packageDescription.trim(),
    weight: Number(values.weight),
    shipping_fee: Number(values.shippingFee),
    shipment_date: values.shipmentDate,
    estimated_delivery_date: values.estimatedDelivery,
  };
}

export async function listShipments() {
  const { data, error } = await getSupabaseClient()
    .from("shipments")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throwSupabaseError(error);
  return data.map(mapShipment);
}

export async function createShipment(values) {
  const { data, error } = await getSupabaseClient()
    .from("shipments")
    .insert(mapShipmentForm(values))
    .select("*")
    .single();

  if (error) throwSupabaseError(error);
  return mapShipment(data);
}

export async function updateShipment(trackingNumber, values) {
  const { data, error } = await getSupabaseClient()
    .from("shipments")
    .update(mapShipmentForm(values))
    .eq("tracking_number", trackingNumber)
    .select("*")
    .single();

  if (error) throwSupabaseError(error);
  return mapShipment(data);
}

export async function updateShipmentStatus(
  trackingNumber,
  status,
  location,
  description = "",
) {
  const client = getSupabaseClient();
  const { data, error } = await client.rpc("update_shipment_status_with_notes", {
    p_tracking_number: trackingNumber,
    p_status: status,
    p_location: location.trim(),
    p_description: description.trim(),
  });

  if (error?.code === "PGRST202") {
    throw new Error(
      "Shipment notifications are not installed. Apply the tracking-history migration and then 20261129221500_status_notification_messages.sql in Supabase. No status change was saved.",
    );
  }

  if (error) throwSupabaseError(error);
  if (!data?.length) throw new Error("The shipment could not be found.");
  return mapShipment(data[0]);
}

export async function deleteShipment(trackingNumber) {
  const { data, error } = await getSupabaseClient()
    .from("shipments")
    .delete()
    .eq("tracking_number", trackingNumber)
    .select("id");

  if (error) throwSupabaseError(error);
  if (!data?.length) throw new Error("The shipment could not be found.");
}

export async function findShipmentByTrackingNumber(trackingNumber) {
  const { data, error } = await getSupabaseClient().rpc("track_shipment", {
    p_tracking_number: trackingNumber.trim().toUpperCase(),
  });

  if (error) throwSupabaseError(error);
  if (!data?.length) return null;

  const row = data[0];
  return {
    trackingNumber: row.tracking_number,
    senderName: row.sender_name,
    receiverName: row.receiver_name,
    origin: row.origin,
    destination: row.destination,
    shipmentDate: row.shipment_date,
    estimatedDelivery: row.estimated_delivery_date,
    currentStatus: row.current_status,
    timeline: Array.isArray(row.timeline) ? row.timeline : [],
  };
}

export async function isShipmentAdmin() {
  const { data, error } = await getSupabaseClient().rpc("is_shipment_admin");
  if (error) throwSupabaseError(error);
  return data === true;
}

export function defaultLocationForStatus(shipment, status) {
  if (status === "On Hold") {
    return shipment.timeline.at(-1)?.location || shipment.origin;
  }
  if (status === "Shipment Created" || status === "Picked Up") {
    return shipment.origin;
  }
  if (status === "Out for Delivery" || status === "Delivered") {
    return shipment.destination;
  }
  return `${shipment.origin} → ${shipment.destination}`;
}

export function formatShipmentDate(date) {
  if (!date) return "";
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return date;
  return new Date(year, month - 1, day).toLocaleDateString("en-CA", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function formatShipmentEventTime(event) {
  if (event.timestamp) {
    const timestamp = new Date(event.timestamp);
    if (!Number.isNaN(timestamp.getTime())) {
      return timestamp.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });
    }
  }

  return [formatShipmentDate(event.date), event.time].filter(Boolean).join(" · ");
}
