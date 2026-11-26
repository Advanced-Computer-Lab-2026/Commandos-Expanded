import { GraduationCap } from 'lucide-react';

export default function AuthPageLayout({ heading, description, items, currentStep, children }) {
  return <main className="auth-page">
    <aside className="auth-intro" aria-label="Commandos">
      <div className="auth-brand">
        <GraduationCap size={25} aria-hidden="true" />
        <div><strong>Commandos</strong><span>University scheduling</span></div>
      </div>
      <div className="auth-intro-content">
        <h2>{heading}</h2>
        <p>{description}</p>
        <ul className="auth-intro-list">
          {items.map(({ label, icon: Icon }, index) => <li key={label} aria-current={currentStep === index ? 'step' : undefined}>
            <Icon size={18} aria-hidden="true" />
            <span>{label}</span>
          </li>)}
        </ul>
      </div>
    </aside>
    <section className="auth-form-pane" aria-labelledby="auth-title">
      <div className="auth-form-content">{children}</div>
    </section>
  </main>;
}
