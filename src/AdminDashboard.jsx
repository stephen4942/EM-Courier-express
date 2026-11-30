import { useEffect, useMemo, useState } from "react";
import "./AdminDashboard.css";
import {
  SHIPMENT_STATUSES,
  createShipment,
  deleteShipment,
  defaultLocationForStatus,
  formatShipmentDate,
  formatShipmentEventTime,
  getStatusNotificationMessage,
  isShipmentAdmin,
  listShipments,
  updateShipment,
  updateShipmentStatus,
} from "./shipments.js";
import { getSupabaseClient, supabaseClient, supabaseConfigError } from "./supabase.js";

function getLocalDate(offsetDays = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function getEmptyShipmentForm() {
  return {
    senderName: "",
    senderPhone: "",
    senderAddress: "",
    receiverName: "",
    receiverPhone: "",
    receiverAddress: "",
    origin: "",
    destination: "",
    packageDescription: "",
    weight: "1",
    shippingFee: "0",
    shipmentDate: getLocalDate(),
    estimatedDelivery: getLocalDate(2),
  };
}

const SHIPMENT_FIELDS = [
  { name: "senderName", label: "Sender name", required: true },
  { name: "senderPhone", label: "Sender phone", type: "tel", required: true },
  { name: "senderAddress", label: "Sender address", multiline: true, required: true },
  { name: "receiverName", label: "Receiver name", required: true },
  { name: "receiverPhone", label: "Receiver phone", type: "tel", required: true },
  { name: "receiverAddress", label: "Receiver address", multiline: true, required: true },
  { name: "origin", label: "Origin", required: true },
  { name: "destination", label: "Destination", required: true },
  {
    name: "packageDescription",
    label: "Package description",
    multiline: true,
    required: true,
  },
  { name: "weight", label: "Weight (kg)", type: "number", min: "0.01", step: "0.01", required: true },
  {
    name: "shippingFee",
    label: "Shipping fee",
    type: "number",
    min: "0",
    step: "0.01",
    required: true,
  },
  { name: "shipmentDate", label: "Shipment date", type: "date", required: true },
  {
    name: "estimatedDelivery",
    label: "Estimated delivery date",
    type: "date",
    required: true,
  },
];

function ShipmentForm({
  initialValues,
  idPrefix = "shipment",
  submitLabel,
  onSubmit,
  onCancel,
  loading = false,
}) {
  const [values, setValues] = useState(() => ({
    ...getEmptyShipmentForm(),
    ...initialValues,
  }));

  function updateField(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
  }

  function submitForm(event) {
    event.preventDefault();
    onSubmit(values);
  }

  return (
    <form className="admin-shipment-form" onSubmit={submitForm}>
      <div className="admin-form-grid">
        {SHIPMENT_FIELDS.map((field) => (
          <label
            className={`admin-field${field.multiline ? " admin-field-wide" : ""}`}
            htmlFor={`${idPrefix}-${field.name}`}
            key={field.name}
          >
            <span>{field.label}</span>
            {field.multiline ? (
              <textarea
                id={`${idPrefix}-${field.name}`}
                name={field.name}
                value={values[field.name]}
                onChange={updateField}
                rows={field.name === "packageDescription" ? 2 : 3}
                required={field.required}
              />
            ) : (
              <input
                id={`${idPrefix}-${field.name}`}
                name={field.name}
                type={field.type || "text"}
                value={values[field.name]}
                onChange={updateField}
                min={field.min}
                step={field.step}
                required={field.required}
              />
            )}
          </label>
        ))}
      </div>
      <div className="admin-form-actions">
        {onCancel && (
          <button className="admin-button admin-button-muted" type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button className="admin-button admin-button-primary" type="submit" disabled={loading}>
          {loading ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

function Timeline({ shipment }) {
  return (
    <ol className="admin-timeline">
      {shipment.timeline.map((event, index) => (
        <li key={event.id || `${event.timestamp || event.date}-${event.time}-${index}`}>
          <span className="admin-timeline-marker" aria-hidden="true">
            ✓
          </span>
          <div>
            <strong>{event.status}</strong>
            <p>{formatShipmentEventTime(event)}</p>
            <small>{event.location}</small>
            {event.description && <p className="admin-timeline-note">{event.description}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

function ShipmentDialog({ shipment, initialMode, onClose, onSave, saving }) {
  const [mode, setMode] = useState(initialMode);
  const details = [
    ["Tracking number", shipment.trackingNumber],
    ["Current status", shipment.currentStatus],
    ["Sender", shipment.senderName],
    ["Sender phone", shipment.senderPhone],
    ["Sender address", shipment.senderAddress],
    ["Receiver", shipment.receiverName],
    ["Receiver phone", shipment.receiverPhone],
    ["Receiver address", shipment.receiverAddress],
    ["Origin", shipment.origin],
    ["Destination", shipment.destination],
    ["Package description", shipment.packageDescription],
    ["Weight", `${shipment.weight} kg`],
    ["Shipping fee", shipment.shippingFee.toFixed(2)],
    ["Shipment date", formatShipmentDate(shipment.shipmentDate)],
    ["Estimated delivery", formatShipmentDate(shipment.estimatedDelivery)],
  ];

  return (
    <div className="admin-modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section
        className="admin-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shipment-dialog-title"
      >
        <div className="admin-modal-header">
          <div>
            <span className="admin-eyebrow">SHIPMENT RECORD</span>
            <h2 id="shipment-dialog-title">
              {mode === "edit" ? "Edit shipment" : "Shipment details"}
            </h2>
          </div>
          <button className="admin-icon-button" type="button" onClick={onClose} aria-label="Close dialog">
            ×
          </button>
        </div>
        {mode === "edit" ? (
          <ShipmentForm
            key={`edit-${shipment.trackingNumber}`}
            idPrefix={`edit-${shipment.trackingNumber}`}
            initialValues={shipment}
            submitLabel="Save changes"
            onSubmit={async (values) => {
              if (await onSave(values)) setMode("details");
            }}
            onCancel={() => setMode("details")}
            loading={saving}
          />
        ) : (
          <>
            <dl className="admin-detail-grid">
              {details.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value || "—"}</dd>
                </div>
              ))}
            </dl>
            <div className="admin-dialog-timeline">
              <h3>Tracking timeline</h3>
              <Timeline shipment={shipment} />
            </div>
            <div className="admin-form-actions">
              <button className="admin-button admin-button-muted" type="button" onClick={onClose}>
                Close
              </button>
              <button
                className="admin-button admin-button-primary"
                type="button"
                onClick={() => setMode("edit")}
              >
                Edit shipment
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function DeleteConfirmation({ shipment, onCancel, onConfirm, loading }) {
  return (
    <div className="admin-modal-backdrop">
      <section
        className="admin-confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-dialog-title"
      >
        <span className="admin-confirm-icon" aria-hidden="true">!</span>
        <h2 id="delete-dialog-title">Delete this shipment?</h2>
        <p>
          Shipment <strong>{shipment.trackingNumber}</strong> will be permanently
          removed from the database.
        </p>
        <div className="admin-form-actions">
          <button className="admin-button admin-button-muted" type="button" onClick={onCancel}>
            Keep shipment
          </button>
          <button
            className="admin-button admin-button-danger"
            type="button"
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? "Deleting…" : "Delete shipment"}
          </button>
        </div>
      </section>
    </div>
  );
}

function formatReceiptCreationDate(shipment) {
  const date = shipment.createdAt
    ? new Date(shipment.createdAt)
    : new Date(`${shipment.shipmentDate}T00:00:00`);

  if (Number.isNaN(date.getTime())) {
    return formatShipmentDate(shipment.shipmentDate);
  }

  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function ShipmentReceipt({ shipment, onBack }) {
  return (
    <main className="receipt-page">
      <div className="receipt-actions">
        <button className="admin-button admin-button-muted" type="button" onClick={onBack}>
          ← Back to dashboard
        </button>
        <button
          className="admin-button admin-button-primary"
          type="button"
          onClick={() => window.print()}
        >
          Print receipt / Save as PDF
        </button>
      </div>

      <article className="shipment-receipt">
        <header className="receipt-header">
          <div className="receipt-brand">
            <span className="receipt-brand-mark" aria-hidden="true">EM</span>
            <div>
              <p className="receipt-company">EM Courier Express Service</p>
              <p className="receipt-tagline">Fast · Safe · Reliable</p>
            </div>
          </div>
          <div className="receipt-document-label">
            <span>SHIPMENT RECEIPT</span>
            <strong>{shipment.currentStatus}</strong>
          </div>
        </header>

        <section className="receipt-tracking">
          <span>TRACKING NUMBER</span>
          <strong>{shipment.trackingNumber}</strong>
          <p>Keep this receipt to track your shipment and confirm delivery details.</p>
        </section>

        <section className="receipt-route" aria-label="Shipment route">
          <div>
            <span>ORIGIN</span>
            <strong>{shipment.origin}</strong>
          </div>
          <span className="receipt-route-arrow" aria-hidden="true">→</span>
          <div>
            <span>DESTINATION</span>
            <strong>{shipment.destination}</strong>
          </div>
        </section>

        <section className="receipt-parties">
          <div className="receipt-section-heading">
            <span>SHIPMENT PARTIES</span>
          </div>
          <div className="receipt-party-grid">
            <div className="receipt-party">
              <span>FROM · SENDER</span>
              <strong>{shipment.senderName}</strong>
              {shipment.senderPhone && <p>{shipment.senderPhone}</p>}
              {shipment.senderAddress && <p>{shipment.senderAddress}</p>}
            </div>
            <div className="receipt-party">
              <span>TO · RECEIVER</span>
              <strong>{shipment.receiverName}</strong>
              {shipment.receiverPhone && <p>{shipment.receiverPhone}</p>}
              {shipment.receiverAddress && <p>{shipment.receiverAddress}</p>}
            </div>
          </div>
        </section>

        <section className="receipt-shipment-info">
          <div className="receipt-section-heading">
            <span>SHIPMENT INFORMATION</span>
          </div>
          <dl className="receipt-info-grid">
            <div>
              <dt>Created</dt>
              <dd>{formatReceiptCreationDate(shipment)}</dd>
            </div>
            <div>
              <dt>Estimated delivery</dt>
              <dd>{shipment.estimatedDelivery
                ? formatShipmentDate(shipment.estimatedDelivery)
                : "Not available"}</dd>
            </div>
            <div>
              <dt>Current status</dt>
              <dd>{shipment.currentStatus}</dd>
            </div>
            <div>
              <dt>Shipment date</dt>
              <dd>{formatShipmentDate(shipment.shipmentDate) || "Not available"}</dd>
            </div>
            <div>
              <dt>Package description</dt>
              <dd>{shipment.packageDescription || "Not provided"}</dd>
            </div>
            <div>
              <dt>Weight</dt>
              <dd>{Number.isFinite(shipment.weight) ? `${shipment.weight} kg` : "Not provided"}</dd>
            </div>
            <div>
              <dt>Shipping fee</dt>
              <dd>{Number.isFinite(shipment.shippingFee)
                ? shipment.shippingFee.toFixed(2)
                : "Not provided"}</dd>
            </div>
          </dl>
        </section>

        <footer className="receipt-footer">
          <strong>Thank you for choosing EM Courier Express Service.</strong>
          <span>For shipment updates, use the tracking number above on our public tracking page.</span>
        </footer>
      </article>
    </main>
  );
}

function AdminLogin({ onLogin, loading, error }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  function submitLogin(event) {
    event.preventDefault();
    onLogin(email.trim(), password);
  }

  return (
    <main className="admin-login-page">
      <a className="admin-back-link" href="#home">← Back to EM Courier Express</a>
      <section className="admin-login-card">
        <div className="admin-login-brand">
          <span className="admin-brand-mark">EM</span>
          <span><strong>EM COURIER</strong><small>ADMIN CONSOLE</small></span>
        </div>
        <span className="admin-eyebrow">ADMIN ACCESS</span>
        <h1>Welcome back</h1>
        <p className="admin-login-intro">Sign in to manage shipments and delivery updates.</p>
        <div className="admin-demo-notice" role="note">
          Sign-in is handled by Supabase Auth. Only accounts added to the
          shipment admin allowlist can access shipment records.
        </div>
        <form className="admin-login-form" onSubmit={submitLogin}>
          <label className="admin-field" htmlFor="admin-email">
            <span>Email address</span>
            <input
              id="admin-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label className="admin-field" htmlFor="admin-password">
            <span>Password</span>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          {error && <p className="admin-login-error" role="alert">{error}</p>}
          <button
            className="admin-button admin-button-primary"
            type="submit"
            disabled={loading || !supabaseClient}
          >
            {loading ? "Signing in…" : "Sign in to dashboard"}
          </button>
        </form>
        {!supabaseClient && (
          <p className="admin-login-error" role="alert">{supabaseConfigError}</p>
        )}
      </section>
    </main>
  );
}

function AdminLoading({ message }) {
  return (
    <main className="admin-login-page">
      <div className="admin-loading" role="status">
        <span className="admin-spinner" aria-hidden="true"></span>
        {message}
      </div>
    </main>
  );
}

function AdminAccessError({ message, onRetry, onSignOut }) {
  return (
    <main className="admin-login-page">
      <section className="admin-login-card admin-access-card">
        <div className="admin-login-brand">
          <span className="admin-brand-mark">EM</span>
          <span><strong>EM COURIER</strong><small>ADMIN CONSOLE</small></span>
        </div>
        <span className="admin-eyebrow">DATABASE ACCESS</span>
        <h1>Dashboard unavailable</h1>
        <p className="admin-access-message" role="alert">{message}</p>
        <div className="admin-form-actions">
          <a className="admin-button admin-button-muted" href="#home">Public website</a>
          {onRetry && (
            <button className="admin-button admin-button-primary" type="button" onClick={onRetry}>
              Retry
            </button>
          )}
          {onSignOut && (
            <button className="admin-button admin-button-muted" type="button" onClick={onSignOut}>
              Sign out
            </button>
          )}
        </div>
      </section>
    </main>
  );
}

function AdminDashboard() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(!supabaseClient);
  const [adminAccess, setAdminAccess] = useState(
    supabaseClient ? "checking" : "unconfigured",
  );
  const [shipments, setShipments] = useState([]);
  const [shipmentsLoading, setShipmentsLoading] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [pendingTracking, setPendingTracking] = useState("");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [formVersion, setFormVersion] = useState(0);
  const [statusDrafts, setStatusDrafts] = useState({});
  const [locationDrafts, setLocationDrafts] = useState({});
  const [noteDrafts, setNoteDrafts] = useState({});
  const [activeShipment, setActiveShipment] = useState(null);
  const [receiptShipment, setReceiptShipment] = useState(null);
  const [dialogMode, setDialogMode] = useState("details");
  const [shipmentToDelete, setShipmentToDelete] = useState(null);
  const userId = session?.user?.id;

  useEffect(() => {
    if (!receiptShipment) return undefined;
    const printTimer = window.setTimeout(() => window.print(), 250);
    return () => window.clearTimeout(printTimer);
  }, [receiptShipment]);

  useEffect(() => {
    if (!supabaseClient) {
      return undefined;
    }

    let active = true;
    const {
      data: { subscription },
    } = supabaseClient.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setAuthReady(true);
      setShipmentsLoading(Boolean(nextSession));
      setAdminAccess(nextSession ? "checking" : "signed-out");
      setError("");
    });

    supabaseClient.auth
      .getSession()
      .then(({ data, error: sessionError }) => {
        if (!active) return;
        if (sessionError) setError(`Could not check your session: ${sessionError.message}`);
        setSession(data.session);
        setAuthReady(true);
        setShipmentsLoading(Boolean(data.session));
        setAdminAccess(data.session ? "checking" : "signed-out");
      })
      .catch((sessionError) => {
        if (!active) return;
        setError(`Could not check your session: ${sessionError.message}`);
        setAuthReady(true);
        setAdminAccess("error");
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!authReady || !userId || !supabaseClient) return undefined;

    let active = true;
    async function verifyAndLoad() {
      try {
        const isAdmin = await isShipmentAdmin();
        if (!active) return;
        if (!isAdmin) {
          setAdminAccess("denied");
          setShipments([]);
          setError("This account is not authorized. Add its user ID to public.shipment_admins in Supabase.");
          return;
        }

        setAdminAccess("allowed");
        const records = await listShipments();
        if (active) setShipments(records);
      } catch (loadError) {
        if (!active) return;
        setAdminAccess("error");
        setError(`Could not load shipment data: ${loadError.message}`);
      } finally {
        if (active) setShipmentsLoading(false);
      }
    }

    verifyAndLoad();
    return () => {
      active = false;
    };
  }, [authReady, userId]);

  async function handleLogin(email, password) {
    setLoginLoading(true);
    setLoginError("");
    try {
      const { error: signInError } = await getSupabaseClient().auth.signInWithPassword({
        email,
        password,
      });
      if (signInError) throw signInError;
      window.location.hash = "#admin/dashboard";
    } catch (signInError) {
      setLoginError(signInError.message);
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleSignOut() {
    try {
      const { error: signOutError } = await getSupabaseClient().auth.signOut();
      if (signOutError) throw signOutError;
    } catch (signOutError) {
      setError(`Could not sign out: ${signOutError.message}`);
    }
  }

  const counts = useMemo(() => ({
    total: shipments.length,
    pending: shipments.filter((shipment) =>
      ["Shipment Created", "Picked Up"].includes(shipment.currentStatus),
    ).length,
    inTransit: shipments.filter((shipment) => shipment.currentStatus === "In Transit").length,
    outForDelivery: shipments.filter(
      (shipment) => shipment.currentStatus === "Out for Delivery",
    ).length,
    delivered: shipments.filter((shipment) => shipment.currentStatus === "Delivered").length,
  }), [shipments]);

  const filteredShipments = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return shipments;
    return shipments.filter((shipment) =>
      [
        shipment.trackingNumber,
        shipment.senderName,
        shipment.receiverName,
      ].some((value) => value.toLowerCase().includes(query)),
    );
  }, [search, shipments]);

  const notifications = useMemo(
    () =>
      shipments
        .flatMap((shipment) =>
          shipment.timeline.map((event, index) => {
            const eventDate = event.timestamp
              ? new Date(event.timestamp)
              : event.date
                ? new Date(`${event.date} ${event.time || "00:00"}`)
                : new Date(shipment.createdAt);
            const timestamp = Number.isNaN(eventDate.getTime())
              ? shipment.createdAt
              : eventDate.toISOString();
            return {
              id: event.id || `${shipment.trackingNumber}-${timestamp || index}-${index}`,
              trackingNumber: shipment.trackingNumber,
              status: event.status,
              timestamp,
              location: event.location,
              message:
                event.description ||
                getStatusNotificationMessage(event.status, event.location),
            };
          }),
        )
        .sort((left, right) => {
          const rightTime = new Date(right.timestamp || 0).getTime();
          const leftTime = new Date(left.timestamp || 0).getTime();
          return rightTime - leftTime;
        })
        .slice(0, 30),
    [shipments],
  );

  async function handleCreateShipment(values) {
    setCreateLoading(true);
    setError("");
    setNotice("");
    try {
      const newShipment = await createShipment(values);
      setShipments((current) => [newShipment, ...current]);
      setFormVersion((current) => current + 1);
      setNotice(`Shipment created. Tracking number: ${newShipment.trackingNumber}`);
    } catch (createError) {
      setError(`Could not create shipment: ${createError.message}`);
    } finally {
      setCreateLoading(false);
    }
  }

  async function handleStatusChange(event, shipment) {
    event.preventDefault();
    const status = statusDrafts[shipment.trackingNumber] || shipment.currentStatus;
    if (status === shipment.currentStatus) {
      setError("");
      setNotice("The shipment status is unchanged, so no notification was created.");
      return;
    }

    const location =
      locationDrafts[shipment.trackingNumber] ??
      defaultLocationForStatus(shipment, status);
    const description = noteDrafts[shipment.trackingNumber] ?? "";
    if (!location.trim()) {
      setError("Enter a location for this status update.");
      return;
    }

    setPendingTracking(shipment.trackingNumber);
    setError("");
    setNotice("");
    try {
      const updatedShipment = await updateShipmentStatus(
        shipment.trackingNumber,
        status,
        location,
        description,
      );
      setShipments((current) =>
        current.map((item) =>
          item.trackingNumber === shipment.trackingNumber ? updatedShipment : item,
        ),
      );
      setStatusDrafts((current) => {
        const next = { ...current };
        delete next[shipment.trackingNumber];
        return next;
      });
      setLocationDrafts((current) => {
        const next = { ...current };
        delete next[shipment.trackingNumber];
        return next;
      });
      setNoteDrafts((current) => {
        const next = { ...current };
        delete next[shipment.trackingNumber];
        return next;
      });
      setNotice(`Updated ${shipment.trackingNumber} to ${status}.`);
    } catch (updateError) {
      setError(`Could not update shipment status: ${updateError.message}`);
    } finally {
      setPendingTracking("");
    }
  }

  async function handleEditShipment(values) {
    setSaveLoading(true);
    setError("");
    setNotice("");
    try {
      const updatedShipment = await updateShipment(activeShipment.trackingNumber, values);
      setShipments((current) =>
        current.map((item) =>
          item.trackingNumber === activeShipment.trackingNumber ? updatedShipment : item,
        ),
      );
      setActiveShipment(updatedShipment);
      setNotice(`Saved changes to ${updatedShipment.trackingNumber}.`);
      return true;
    } catch (updateError) {
      setError(`Could not save shipment changes: ${updateError.message}`);
      return false;
    } finally {
      setSaveLoading(false);
    }
  }

  async function handleDeleteShipment() {
    setDeleteLoading(true);
    setError("");
    setNotice("");
    try {
      await deleteShipment(shipmentToDelete.trackingNumber);
      setShipments((current) =>
        current.filter(
          (shipment) => shipment.trackingNumber !== shipmentToDelete.trackingNumber,
        ),
      );
      setNotice(`Deleted shipment ${shipmentToDelete.trackingNumber}.`);
      setShipmentToDelete(null);
    } catch (deleteError) {
      setError(`Could not delete shipment: ${deleteError.message}`);
    } finally {
      setDeleteLoading(false);
    }
  }

  if (!authReady) {
    return <AdminLoading message="Checking Supabase session…" />;
  }

  if (!session) {
    return (
      <AdminLogin
        onLogin={handleLogin}
        loading={loginLoading}
        error={loginError || error}
      />
    );
  }

  if (adminAccess === "checking") {
    return <AdminLoading message="Checking admin access and loading shipments…" />;
  }

  if (adminAccess === "denied" || adminAccess === "error" || adminAccess === "unconfigured") {
    return (
      <AdminAccessError
        message={error || supabaseConfigError}
        onRetry={adminAccess === "error" ? () => window.location.reload() : null}
        onSignOut={handleSignOut}
      />
    );
  }

  if (receiptShipment) {
    return (
      <ShipmentReceipt
        shipment={receiptShipment}
        onBack={() => setReceiptShipment(null)}
      />
    );
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <a className="admin-sidebar-brand" href="#admin-overview">
          <span className="admin-brand-mark">EM</span>
          <span><strong>EM COURIER</strong><small>ADMIN CONSOLE</small></span>
        </a>
        <div className="admin-nav-label">WORKSPACE</div>
        <nav className="admin-side-nav" aria-label="Admin navigation">
          <a href="#admin-overview"><span aria-hidden="true">▦</span> Overview</a>
          <a href="#admin-new-shipment"><span aria-hidden="true">＋</span> New shipment</a>
          <a href="#admin-shipments"><span aria-hidden="true">≡</span> Shipments</a>
          <a href="#admin-notifications"><span aria-hidden="true">◉</span> Notifications</a>
        </nav>
        <div className="admin-sidebar-bottom">
          <a href="#home"><span aria-hidden="true">↗</span> Public website</a>
          <button type="button" onClick={handleSignOut}>
            <span aria-hidden="true">⇥</span> Sign out
          </button>
          <div className="admin-sidebar-demo">Supabase · RLS protected</div>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div>
            <span className="admin-eyebrow">EM COURIER EXPRESS</span>
            <h1>Shipment dashboard</h1>
          </div>
          <a className="admin-button admin-button-primary" href="#admin-new-shipment">
            + New shipment
          </a>
        </header>

        <div className="admin-content">
          <div className="admin-demo-notice" role="note">
            Shipments are stored in Supabase. Row Level Security restricts
            shipment records to approved admin accounts; public tracking uses a
            limited database function.
          </div>
          {error && <p className="admin-alert admin-alert-error" role="alert">{error}</p>}
          {notice && <p className="admin-alert admin-alert-success" role="status">{notice}</p>}

          <section className="admin-section" id="admin-overview">
            <div className="admin-section-heading">
              <div>
                <span className="admin-eyebrow">AT A GLANCE</span>
                <h2>Overview</h2>
              </div>
              <span className="admin-updated-label">Live from Supabase</span>
            </div>
            <div className="admin-summary-grid">
              <SummaryCard label="Total shipments" value={counts.total} icon="□" tone="blue" />
              <SummaryCard label="Pending" value={counts.pending} icon="◷" tone="amber" />
              <SummaryCard label="In transit" value={counts.inTransit} icon="↗" tone="violet" />
              <SummaryCard label="Out for delivery" value={counts.outForDelivery} icon="⌖" tone="teal" />
              <SummaryCard label="Delivered" value={counts.delivered} icon="✓" tone="green" />
            </div>
          </section>

          <section className="admin-section" id="admin-new-shipment">
            <div className="admin-section-heading">
              <div>
                <span className="admin-eyebrow">SHIPMENT INTAKE</span>
                <h2>Create a shipment</h2>
                <p>Supabase generates a unique tracking number when you save.</p>
              </div>
            </div>
            <div className="admin-panel">
              <ShipmentForm
                key={formVersion}
                submitLabel="Create shipment"
                onSubmit={handleCreateShipment}
                loading={createLoading}
              />
            </div>
          </section>

          <section className="admin-section" id="admin-shipments">
            <div className="admin-section-heading admin-list-heading">
              <div>
                <span className="admin-eyebrow">SHIPMENT CONTROL</span>
                <h2>Manage shipments</h2>
                <p>Search, review, update status, or edit a shipment record.</p>
              </div>
              <label className="admin-search">
                <span className="visually-hidden">Search shipments</span>
                <span aria-hidden="true">⌕</span>
                <input
                  type="search"
                  placeholder="Tracking, sender, receiver"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
            </div>
            <div className="admin-table-panel">
              {shipmentsLoading ? (
                <div className="admin-table-loading" role="status">
                  <span className="admin-spinner" aria-hidden="true"></span>
                  Loading shipments from Supabase…
                </div>
              ) : (
                <div className="admin-table-scroll">
                <table className="admin-shipment-table">
                  <thead>
                    <tr>
                      <th>Tracking number</th>
                      <th>Sender</th>
                      <th>Receiver</th>
                      <th>Origin</th>
                      <th>Destination</th>
                      <th>Current status</th>
                      <th>Shipment date</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredShipments.map((shipment) => {
                      const status =
                        statusDrafts[shipment.trackingNumber] || shipment.currentStatus;
                      const location =
                        locationDrafts[shipment.trackingNumber] ??
                        defaultLocationForStatus(shipment, status);
                      const note = noteDrafts[shipment.trackingNumber] ?? "";

                      return (
                        <tr key={shipment.trackingNumber}>
                          <td className="admin-tracking-cell">{shipment.trackingNumber}</td>
                          <td>{shipment.senderName}</td>
                          <td>{shipment.receiverName}</td>
                          <td>{shipment.origin}</td>
                          <td>{shipment.destination}</td>
                          <td>
                            <span className={`admin-status-pill ${statusClass(shipment.currentStatus)}`}>
                              {shipment.currentStatus}
                            </span>
                            <form
                              className="admin-status-form"
                              onSubmit={(event) => handleStatusChange(event, shipment)}
                            >
                              <label className="visually-hidden" htmlFor={`status-${shipment.trackingNumber}`}>
                                Update shipment status
                              </label>
                              <select
                                id={`status-${shipment.trackingNumber}`}
                                value={status}
                                disabled={pendingTracking === shipment.trackingNumber}
                                onChange={(event) => {
                                  const nextStatus = event.target.value;
                                  setStatusDrafts((current) => ({
                                    ...current,
                                    [shipment.trackingNumber]: nextStatus,
                                  }));
                                  setLocationDrafts((current) => ({
                                    ...current,
                                    [shipment.trackingNumber]: defaultLocationForStatus(
                                      shipment,
                                      nextStatus,
                                    ),
                                  }));
                                }}
                              >
                                {SHIPMENT_STATUSES.map((item) => (
                                  <option key={item} value={item}>{item}</option>
                                ))}
                              </select>
                              <label className="visually-hidden" htmlFor={`location-${shipment.trackingNumber}`}>
                                Status update location
                              </label>
                              <input
                                id={`location-${shipment.trackingNumber}`}
                                value={location}
                                disabled={pendingTracking === shipment.trackingNumber}
                                onChange={(event) =>
                                  setLocationDrafts((current) => ({
                                    ...current,
                                    [shipment.trackingNumber]: event.target.value,
                                  }))
                                }
                                required
                              />
                              <label
                                className="visually-hidden"
                                htmlFor={`note-${shipment.trackingNumber}`}
                              >
                                Customer-visible shipment update note
                              </label>
                              <input
                                id={`note-${shipment.trackingNumber}`}
                                value={note}
                                placeholder="Optional customer note"
                                maxLength={500}
                                disabled={pendingTracking === shipment.trackingNumber}
                                onChange={(event) =>
                                  setNoteDrafts((current) => ({
                                    ...current,
                                    [shipment.trackingNumber]: event.target.value,
                                  }))
                                }
                              />
                              <small className="admin-status-note-help">
                                Customer-visible; do not include personal or contact details.
                              </small>
                              <button
                                type="submit"
                                disabled={
                                  pendingTracking === shipment.trackingNumber ||
                                  status === shipment.currentStatus
                                }
                              >
                                {pendingTracking === shipment.trackingNumber
                                  ? "Saving…"
                                  : status === shipment.currentStatus
                                    ? "No change"
                                    : "Update"}
                              </button>
                            </form>
                          </td>
                          <td>{formatShipmentDate(shipment.shipmentDate)}</td>
                          <td>
                            <div className="admin-row-actions">
                              <button
                                type="button"
                                disabled={pendingTracking === shipment.trackingNumber}
                                onClick={() => setReceiptShipment(shipment)}
                              >
                                Print Receipt
                              </button>
                              <button
                                type="button"
                                disabled={pendingTracking === shipment.trackingNumber}
                                onClick={() => {
                                  setActiveShipment(shipment);
                                  setDialogMode("details");
                                }}
                              >
                                View
                              </button>
                              <button
                                type="button"
                                disabled={pendingTracking === shipment.trackingNumber}
                                onClick={() => {
                                  setActiveShipment(shipment);
                                  setDialogMode("edit");
                                }}
                              >
                                Edit
                              </button>
                              <button
                                className="admin-delete-link"
                                type="button"
                                disabled={pendingTracking === shipment.trackingNumber}
                                onClick={() => setShipmentToDelete(shipment)}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredShipments.length === 0 && (
                      <tr>
                        <td className="admin-empty-row" colSpan="8">
                          {shipments.length
                            ? "No shipments match your search."
                            : "No shipments yet. Create a shipment to get started."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
                </div>
              )}
              <div className="admin-table-footer">
                Showing {filteredShipments.length} of {shipments.length} shipments
              </div>
            </div>
          </section>

          <section className="admin-section" id="admin-notifications">
            <div className="admin-section-heading">
              <div>
                <span className="admin-eyebrow">CUSTOMER UPDATES</span>
                <h2>Notification history</h2>
                <p>Status messages are saved with shipment history and ready for future email delivery. Emails are not sent yet.</p>
              </div>
            </div>
            <div className="admin-notification-panel">
              {shipmentsLoading ? (
                <div className="admin-table-loading" role="status">
                  <span className="admin-spinner" aria-hidden="true"></span>
                  Loading notification history…
                </div>
              ) : notifications.length ? (
                <ol className="admin-notification-list">
                  {notifications.map((notification) => (
                    <li key={notification.id}>
                      <span className="admin-notification-icon" aria-hidden="true">↗</span>
                      <div className="admin-notification-body">
                        <div className="admin-notification-heading">
                          <strong>{notification.status}</strong>
                          <span>{notification.trackingNumber}</span>
                        </div>
                        <p>{notification.message}</p>
                        <small>
                          {formatShipmentEventTime({
                            timestamp: notification.timestamp,
                          })}
                          {notification.location ? ` · ${notification.location}` : ""}
                        </small>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="admin-notification-empty">
                  No shipment updates yet. Updates will appear here after shipments are created or their statuses change.
                </p>
              )}
            </div>
          </section>
        </div>
      </main>

      {activeShipment && (
        <ShipmentDialog
          shipment={activeShipment}
          initialMode={dialogMode}
          onClose={() => setActiveShipment(null)}
          onSave={handleEditShipment}
          saving={saveLoading}
        />
      )}
      {shipmentToDelete && (
        <DeleteConfirmation
          shipment={shipmentToDelete}
          onCancel={() => setShipmentToDelete(null)}
          onConfirm={handleDeleteShipment}
          loading={deleteLoading}
        />
      )}
    </div>
  );
}

function SummaryCard({ label, value, icon, tone }) {
  return (
    <article className="admin-summary-card">
      <span className={`admin-summary-icon ${tone}`}>{icon}</span>
      <span className="admin-summary-label">{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function statusClass(status) {
  return `status-${status.toLowerCase().replaceAll(" ", "-")}`;
}

export default AdminDashboard;
