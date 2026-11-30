import { useEffect, useState } from "react";
import AdminDashboard from "./AdminDashboard.jsx";
import "./App.css";
import {
  SHIPMENT_STATUSES,
  findShipmentByTrackingNumber,
  formatShipmentDate,
  formatShipmentEventTime,
} from "./shipments.js";

const PROGRESS_STATUSES = SHIPMENT_STATUSES.filter((status) => status !== "On Hold");

function getShipmentProgressIndex(shipment) {
  const progressStatus =
    shipment.currentStatus === "On Hold"
      ? [...shipment.timeline]
          .reverse()
          .find((event) => PROGRESS_STATUSES.includes(event.status))?.status
      : shipment.currentStatus;
  const index = PROGRESS_STATUSES.indexOf(progressStatus);
  return index < 0 ? 0 : index;
}

function App() {
  const [isAdminRoute, setIsAdminRoute] = useState(() =>
    window.location.hash.startsWith("#admin"),
  );
  const [trackingNumber, setTrackingNumber] = useState("");
  const [trackingMessage, setTrackingMessage] = useState("");
  const [shipment, setShipment] = useState(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const progressIndex = shipment ? getShipmentProgressIndex(shipment) : -1;
  const shipmentOnHold = shipment?.currentStatus === "On Hold";

  useEffect(() => {
    function updateRoute() {
      setIsAdminRoute(window.location.hash.startsWith("#admin"));
    }

    window.addEventListener("hashchange", updateRoute);
    return () => window.removeEventListener("hashchange", updateRoute);
  }, []);

  async function trackPackage(event) {
    event.preventDefault();
    const number = trackingNumber.trim().toUpperCase();

    if (!number) {
      setShipment(null);
      setTrackingMessage("Enter a tracking number to continue.");
      return;
    }

    setTrackingLoading(true);
    setShipment(null);
    setTrackingMessage("");
    try {
      const matchingShipment = await findShipmentByTrackingNumber(number);
      if (matchingShipment) {
        setShipment(matchingShipment);
      } else {
        setTrackingMessage(
          `We couldn't find a shipment for ${number}. Check the number and try again.`,
        );
      }
    } catch (error) {
      setTrackingMessage(error.message);
    } finally {
      setTrackingLoading(false);
    }
  }

  if (isAdminRoute) {
    return <AdminDashboard />;
  }

  return (
    <div className="website">
      <header className="navbar">
        <div className="navbar-inner">
          <a className="logo" href="#home" aria-label="EM Courier Express home">
            <span className="logo-icon" aria-hidden="true">
              EM
            </span>
            <span className="logo-copy">
              <strong>EM COURIER</strong>
              <small>EXPRESS SERVICE</small>
            </span>
          </a>

          <nav className="nav-links" aria-label="Main navigation">
            <a href="#home">Home</a>
            <a href="#services">Services</a>
            <a href="#about">About Us</a>
            <a href="#contact">Contact</a>
            <a href="#admin">Admin</a>
          </nav>

          <a href="#tracking" className="nav-button">
            Track Shipment <span aria-hidden="true">→</span>
          </a>
        </div>
      </header>

      <main>
        <section className="hero" id="home">
          <div className="hero-inner">
            <div className="hero-content">
              <span className="tagline">FAST · SAFE · RELIABLE</span>
              <h1>
                Every delivery,
                <span> right on time.</span>
              </h1>
              <p>
                From everyday parcels to time-sensitive shipments, count on
                EM Courier Express to get it there safely and reliably.
              </p>

              <div className="hero-buttons">
                <a href="#tracking" className="primary-button">
                  Track your package <span aria-hidden="true">→</span>
                </a>
                <a href="#services" className="secondary-button">
                  Explore services
                </a>
              </div>

              <div className="hero-promise">
                <span className="promise-check" aria-hidden="true">
                  ✓
                </span>
                Careful handling at every step
              </div>
            </div>

            <div className="hero-visual" aria-label="A package on its way">
              <div className="visual-orbit orbit-one"></div>
              <div className="visual-orbit orbit-two"></div>
              <div className="tracking-card">
                <div className="tracking-card-top">
                  <span className="package-icon" aria-hidden="true">
                    📦
                  </span>
                  <span className="status">
                    <span className="status-dot"></span>
                    On the move
                  </span>
                </div>
                <h2>Your delivery, in motion.</h2>
                <p className="card-intro">
                  We keep every shipment moving with care.
                </p>

                <div className="delivery-steps">
                  <div className="delivery-step">
                    <span className="step-marker step-complete">✓</span>
                    <div>
                      <h3>Picked up</h3>
                      <p>Collected with care</p>
                    </div>
                    <span className="step-time">09:15</span>
                  </div>
                  <div className="delivery-step">
                    <span className="step-marker step-current"></span>
                    <div>
                      <h3>In transit</h3>
                      <p>Heading to its destination</p>
                    </div>
                    <span className="step-time">Now</span>
                  </div>
                  <div className="delivery-step">
                    <span className="step-marker step-upcoming"></span>
                    <div>
                      <h3>Delivered</h3>
                      <p>Safely to your door</p>
                    </div>
                    <span className="step-time">Next</span>
                  </div>
                </div>
                <div className="card-footer">
                  <span>Handled with care</span>
                  <span aria-hidden="true">✦</span>
                </div>
              </div>
              <div className="floating-note">
                <span className="note-icon" aria-hidden="true">✓</span>
                <span><strong>Safe hands</strong><small>Every delivery</small></span>
              </div>
            </div>
          </div>
        </section>

        <section className="tracking-section" id="tracking">
          <div className="tracking-container">
            <div className="tracking-text">
              <span className="section-label">SHIPMENT UPDATES</span>
              <h2>Where is your package?</h2>
              <p>Enter your tracking number to get started.</p>
            </div>
            <form className="tracking-form" onSubmit={trackPackage}>
              <label className="visually-hidden" htmlFor="tracking-number">
                Tracking number
              </label>
              <input
                id="tracking-number"
                type="text"
                placeholder="e.g. EMX123456789"
                value={trackingNumber}
                onChange={(event) => {
                  setTrackingNumber(event.target.value);
                  setTrackingMessage("");
                  setShipment(null);
                }}
                autoComplete="off"
                required
              />
              <button type="submit" disabled={trackingLoading}>
                {trackingLoading ? "Searching…" : "Track package"}{" "}
                {!trackingLoading && <span aria-hidden="true">→</span>}
              </button>
              <p className="tracking-message" aria-live="polite">
                {trackingMessage}
              </p>
            </form>
          </div>
          <p className="tracking-hint">
            Enter the tracking number provided when your shipment was created.
          </p>
          {shipment && (
            <section
              className="shipment-result"
              aria-labelledby="shipment-result-title"
              aria-live="polite"
            >
              <div className="shipment-result-heading">
                <div>
                  <span className="result-label">SHIPMENT DETAILS</span>
                  <h3 id="shipment-result-title">Tracking {shipment.trackingNumber}</h3>
                </div>
                <span className="shipment-status">{shipment.currentStatus}</span>
              </div>

              <dl className="shipment-details">
                <div>
                  <dt>Tracking number</dt>
                  <dd>{shipment.trackingNumber}</dd>
                </div>
                <div>
                  <dt>Sender</dt>
                  <dd>{shipment.senderName}</dd>
                </div>
                <div>
                  <dt>Receiver</dt>
                  <dd>{shipment.receiverName}</dd>
                </div>
                <div>
                  <dt>Origin</dt>
                  <dd>{shipment.origin}</dd>
                </div>
                <div>
                  <dt>Destination</dt>
                  <dd>{shipment.destination}</dd>
                </div>
                <div>
                  <dt>Shipment date</dt>
                  <dd>{formatShipmentDate(shipment.shipmentDate)}</dd>
                </div>
                <div>
                  <dt>Estimated delivery</dt>
                  <dd>{formatShipmentDate(shipment.estimatedDelivery)}</dd>
                </div>
              </dl>

              <div className="shipment-timeline">
                <h4>Shipment progress</h4>
                <ol>
                  {PROGRESS_STATUSES.map((status, index) => {
                    const stepState = shipmentOnHold
                      ? index <= progressIndex
                        ? "complete"
                        : "upcoming"
                      : index < progressIndex
                        ? "complete"
                        : index === progressIndex
                          ? "current"
                          : "upcoming";

                    return (
                      <li className={`timeline-step ${stepState}`} key={status}>
                        <span className="timeline-marker" aria-hidden="true">
                          {stepState === "complete" ? "✓" : ""}
                        </span>
                        <span className="timeline-copy">
                          <strong>{status}</strong>
                          <small>{stepState === "upcoming" ? "Upcoming" : stepState === "current" ? "Current step" : "Completed"}</small>
                        </span>
                      </li>
                    );
                  })}
                </ol>
                <h4 className="shipment-history-title">Customer updates &amp; tracking history</h4>
                {shipment.timeline.length ? (
                  <ol className="shipment-history-list">
                    {shipment.timeline.map((event, index) => {
                      const isCurrent = index === shipment.timeline.length - 1;
                      return (
                        <li
                          className={`history-event ${isCurrent ? "current" : "complete"}`}
                          key={event.id || `${event.timestamp || event.date}-${event.time}-${index}`}
                        >
                          <span className="history-marker" aria-hidden="true">
                            {isCurrent ? "•" : "✓"}
                          </span>
                          <div className="history-event-content">
                            <div className="history-event-heading">
                              <strong>{event.status}</strong>
                              <span>{isCurrent ? "Current status" : "Completed"}</span>
                            </div>
                            <time dateTime={event.timestamp || undefined}>
                              {formatShipmentEventTime(event)}
                            </time>
                            {event.location && (
                              <p className="history-location">{event.location}</p>
                            )}
                            {event.description && (
                              <p className="history-note">{event.description}</p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="history-empty">No tracking events have been recorded yet.</p>
                )}
              </div>
            </section>
          )}
        </section>

        <section className="services-section" id="services">
          <div className="section-heading">
            <span className="section-label">WHAT WE DO</span>
            <h2>Delivery that works for you</h2>
            <p>Flexible, dependable shipping for every kind of delivery.</p>
          </div>

          <div className="services-grid">
            <article className="service-card">
              <span className="service-icon" aria-hidden="true">↗</span>
              <h3>Express delivery</h3>
              <p>
                For the moments when every minute matters. Fast, dependable
                delivery for time-sensitive shipments.
              </p>
              <a href="#tracking">Track a delivery <span aria-hidden="true">→</span></a>
            </article>
            <article className="service-card">
              <span className="service-icon" aria-hidden="true">□</span>
              <h3>Parcel shipping</h3>
              <p>
                From small parcels to larger shipments, we handle your goods
                with care from pickup to delivery.
              </p>
              <a href="#tracking">Track a delivery <span aria-hidden="true">→</span></a>
            </article>
            <article className="service-card">
              <span className="service-icon" aria-hidden="true">◎</span>
              <h3>International shipping</h3>
              <p>
                Ship with confidence across borders with reliable service
                connecting destinations around the world.
              </p>
              <a href="#tracking">Track a delivery <span aria-hidden="true">→</span></a>
            </article>
          </div>
        </section>

        <section className="about-section" id="about">
          <div className="about-visual" aria-hidden="true">
            <div className="about-mark">EM<span>+</span></div>
            <div className="about-caption">Moving what matters.</div>
          </div>
          <div className="about-content">
            <span className="section-label">ABOUT EM COURIER</span>
            <h2>People and packages, connected.</h2>
            <p>
              We believe delivery should feel simple. Our team is committed to
              careful handling, dependable service, and keeping you informed
              from pickup through arrival.
            </p>
            <ul className="about-features">
              <li><span aria-hidden="true">✓</span> Service you can count on</li>
              <li><span aria-hidden="true">✓</span> Care at every step</li>
              <li><span aria-hidden="true">✓</span> Support when you need us</li>
            </ul>
          </div>
        </section>
      </main>

      <footer className="footer" id="contact">
        <div className="footer-main">
          <div className="footer-brand">
            <a className="logo footer-logo" href="#home" aria-label="EM Courier Express home">
              <span className="logo-icon" aria-hidden="true">EM</span>
              <span className="logo-copy">
                <strong>EM COURIER</strong>
                <small>EXPRESS SERVICE</small>
              </span>
            </a>
            <p>Fast. Safe. Reliable. We’re here to help your deliveries get there.</p>
          </div>
          <div className="footer-contact">
            <h2>Need a hand?</h2>
            <p>Our team is ready to help with your delivery questions.</p>
            <a href="mailto:support@emcourierexpress.com">
              Contact our team <span aria-hidden="true">→</span>
            </a>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© 2026 EM Courier Express Service</span>
          <a href="#home">Back to top ↑</a>
        </div>
      </footer>
    </div>
  );
}

export default App;
