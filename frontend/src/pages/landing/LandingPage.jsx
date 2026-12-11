import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import PlanCard from "./PlanCard";
import { getPublicPlans } from "../../services/publicService";
import "./Landing.css";
import "./LandingHome.css";

const features = [
  ["Attendance", "Employees clock in and out. HR can review attendance history separately from monthly payroll."],
  ["Leave", "Employees request leave and follow its status. HR and the employee’s department manager can review it."],
  ["People records", "Keep employee details, departments, designations, and reporting lines in one workspace."],
  ["Monthly payroll", "Use saved salary components and adjustments to prepare payroll, approve runs, and issue payslips."],
];

const steps = [
  { icon: "settings", title: "Set up your workspace" },
  { icon: "people", title: "Assign roles" },
  { icon: "calendar", title: "Run daily HR" },
];

const questions = [
  ["How do I create a company workspace?", "Choose a plan and enter your company details. When your workspace is ready, sign in with the owner account to set up your team."],
  ["Who can see our company’s records?", "PeopleDesk keeps each company’s records separate and uses permissions to control what users in that workspace can see and do."],
  ["Can employees use PeopleDesk themselves?", "Yes. Employees can clock in and out, apply for leave, check their request status, and view approved payslips."],
  ["Who reviews leave requests?", "HR and the employee’s department manager can review in either order. Both approvals are required when a manager review applies."],
  ["How is paid billing handled?", "Choose monthly or yearly billing. The Plans section shows the current offers and prices before you start checkout."],
  ["Does payroll handle statutory deductions and filings?", "Payroll supports salary components, adjustments, approvals, and payslips. Indian salary TDS and EPF calculations and statutory filings are outside the current scope."],
];

function WorkflowIcon({ name }) {
  const paths = {
    calendar: "M8 2v4m8-4v4M3 9h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
    people: "M15.5 21v-2.5c0-2.2-1.7-4-4-4H6c-2.3 0-4 1.8-4 4V21m20 0v-2.5a4 4 0 0 0-3.3-4M13 7.5a4.25 4.25 0 1 1-8.5 0 4.25 4.25 0 0 1 8.5 0Zm4-4a4.2 4.2 0 0 1 0 8",
    check: "M8 12l3 3 5-6m6 3a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
    settings: "M9 3h6l.8 2.8 2 .9L20 6l3 5-2.2 2.2-.2 2.3 1.2 2.6-4.8 3-2.5-1.5h-2.4L10 22l-5.3-2.8.7-2.8L4.3 14 2 12l2.8-5 2.7.3L9 5.5V3Zm6.5 9a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z",
  };

  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

function PublicNav({ label }) {
  return (
    <nav aria-label={label} className="pdh-nav">
      <a href="#features">Features</a>
      <a href="#plans">Plans</a>
      <Link to="/login">Log in</Link>
    </nav>
  );
}

function LeaveWorkflow() {
  return (
    <figure className="pdh-workflow">
      <figcaption>Example leave request</figcaption>
      <div className="pdh-workflow-start">
        <WorkflowIcon name="calendar" />
        <strong>Employee submits</strong>
      </div>
      <svg className="pdh-workflow-branch" viewBox="0 0 120 48" preserveAspectRatio="none" fill="none" aria-hidden="true">
        <path d="M60 0v24M3 48V32a8 8 0 0 1 8-8h98a8 8 0 0 1 8 8v16" vectorEffect="non-scaling-stroke" />
      </svg>
      <ul className="pdh-workflow-reviews">
        <li>
          <WorkflowIcon name="people" />
          <strong>HR review</strong>
        </li>
        <li>
          <WorkflowIcon name="check" />
          <strong>Manager review</strong>
          <span>When required</span>
        </li>
      </ul>
      <p>Reviews can happen in either order.</p>
    </figure>
  );
}

function Tagline() {
  const taglineRef = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const tagline = taglineRef.current;
    if (!tagline || !("IntersectionObserver" in window)) return;

    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting);
      if (entry.isIntersecting) observer.disconnect();
    }, { threshold: 0.45 });

    observer.observe(tagline);
    return () => observer.disconnect();
  }, []);

  return (
    <section className="pdh-tagline" aria-label="PeopleDesk tagline">
      <p ref={taglineRef} className={visible ? "is-visible" : undefined}>
        <span>Less</span>{" "}<span>admin.</span><br />
        <span>More</span>{" "}<span>people.</span>
      </p>
    </section>
  );
}

export default function LandingPage() {
  const [plans, setPlans] = useState([]);
  const [plansState, setPlansState] = useState("loading");
  const [billing, setBilling] = useState("monthly");
  const { hash } = useLocation();

  const loadPlans = () => {
    getPublicPlans()
      .then((list) => {
        setPlans(list);
        setPlansState("ready");
      })
      .catch(() => setPlansState("error"));
  };

  useEffect(() => {
    document.title = "PeopleDesk | Attendance, leave, and payroll";
    loadPlans();
  }, []);

  // Scroll after plan cards have been drawn when arriving from checkout.
  useEffect(() => {
    if (hash && plansState !== "loading") {
      document.getElementById(hash.slice(1))?.scrollIntoView();
    }
  }, [hash, plansState]);

  return (
    <div className="pd-landing pdh">
      <a href="#main" className="pd-skip">Skip to content</a>

      <header className="pdh-wrap pdh-header">
        <Link to="/" className="pdh-wordmark" aria-label="PeopleDesk home">PeopleDesk</Link>
        <PublicNav label="Main" />
      </header>

      <main id="main" tabIndex={-1}>
        <section className="pdh-wrap pdh-hero" aria-labelledby="pdh-hero-title">
          <div className="pdh-hero-copy">
            <h1 id="pdh-hero-title" className="pdh-heading-1">Run attendance, leave, and payroll in one place</h1>
            <p>Give HR, managers, and employees one workspace with access suited to their roles.</p>
            <a href="#plans" className="pd-btn is-dark">See plans</a>
          </div>
          <img className="pdh-hero-art" src="/images/peopledesk-workspace.webp" alt="" width="960" height="960" fetchPriority="high" />
          <LeaveWorkflow />
        </section>

        <section className="pdh-setup" aria-labelledby="pdh-setup-title">
          <div className="pdh-wrap pdh-setup-inner">
            <h2 id="pdh-setup-title" className="pdh-heading-2">From setup to daily HR</h2>
            <ol>
              {steps.map(({ icon, title }) => (
                <li key={title}><WorkflowIcon name={icon} /><span>{title}</span></li>
              ))}
            </ol>
          </div>
        </section>

        <Tagline />

        <section id="features" className="pdh-wrap pdh-section pdh-features" aria-labelledby="pdh-features-title">
          <h2 id="pdh-features-title" className="pdh-heading-2">What PeopleDesk runs</h2>
          <dl>
            {features.map(([title, description]) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{description}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="pdh-plans" aria-labelledby="pdh-plans-title">
          <div id="plans" className="pdh-wrap pdh-section">
            <div className="pd-plans-head">
              <div>
                <h2 id="pdh-plans-title" className="pdh-heading-2">Plans</h2>
                <p>Pick a plan that fits your company.</p>
              </div>
              <div className="pd-billing" role="group" aria-label="Billing period">
                <button type="button" aria-pressed={billing === "monthly"} onClick={() => setBilling("monthly")}>Monthly</button>
                <button type="button" aria-pressed={billing === "yearly"} onClick={() => setBilling("yearly")}>Yearly</button>
              </div>
            </div>

            {plansState === "loading" && (
              <>
                <p className="pdh-visually-hidden" role="status">Loading plans</p>
                <div className="pd-plan-grid" aria-hidden="true">
                  {[0, 1, 2].map((index) => (
                    <div className="pd-plan pdh-plan-skeleton" key={index}><span /><span /><span /></div>
                  ))}
                </div>
              </>
            )}
            {plansState === "error" && (
              <div className="pdh-plans-message">
                <p role="alert">Plans couldn’t be loaded.</p>
                <button
                  type="button"
                  className="pd-link"
                  onClick={() => {
                    setPlansState("loading");
                    loadPlans();
                  }}
                >
                  Try again
                </button>
              </div>
            )}
            {plansState === "ready" && plans.length === 0 && (
              <p className="pdh-plans-message" role="status">No plans are on offer right now.</p>
            )}
            {plansState === "ready" && plans.length > 0 && (
              <div className="pd-plan-grid">
                {plans.map((plan) => (
                  <PlanCard key={plan.code} plan={plan} billing={billing} />
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="pdh-wrap pdh-section pdh-faq" aria-labelledby="pdh-faq-title">
          <h2 id="pdh-faq-title" className="pdh-heading-2">Frequently asked questions</h2>
          <div>
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="pdh-close" aria-labelledby="pdh-close-title">
          <div className="pdh-wrap pdh-section">
            <h2 id="pdh-close-title" className="pdh-heading-2">Bring your company’s HR into one place</h2>
            <a href="#plans" className="pd-btn is-dark">See plans</a>
          </div>
        </section>
      </main>

      <footer className="pdh-wrap pdh-footer">
        <Link to="/" className="pdh-wordmark" aria-label="PeopleDesk home">PeopleDesk</Link>
        <PublicNav label="Footer" />
        <p>© {new Date().getFullYear()} PeopleDesk</p>
      </footer>
    </div>
  );
}
