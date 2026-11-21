import { Children, isValidElement, useContext, useEffect, useId, useRef, useState } from 'react';
import SelectField from './SelectField';
import MultiFilterSelect from './MultiFilterSelect';
import { FilterContext } from '../layout/filterContext';

function optionText(children) {
  return Children.toArray(children).map(child => isValidElement(child) ? optionText(child.props.children) : String(child)).join('');
}
function choices(children, group = '', groupDisabled = false) {
  return Children.toArray(children).flatMap(child => {
    if (!isValidElement(child)) return [];
    if (child.type === 'option') return [{ value:child.props.value ?? optionText(child.props.children), label:optionText(child.props.children), disabled:groupDisabled || child.props.disabled, group }];
    return choices(child.props.children, child.type === 'optgroup' ? child.props.label : group, groupDisabled || child.props.disabled);
  });
}

// Retain a native select for FormData, required validation and reset semantics.
// The visible combobox changes that same control and emits its normal change event.
export default function PortalSelect({ children, value, defaultValue, onChange, label, id, className = '', style, ...props }) {
  const filterContext = useContext(FilterContext);
  const generated = useId(), native = useRef(null), control = useRef(null);
  const options = choices(children);
  const [localValue, setLocalValue] = useState(defaultValue ?? options[0]?.value ?? '');
  const [invalid, setInvalid] = useState('');
  const current = value !== undefined ? value : localValue;
  useEffect(() => {
    const form = native.current?.form;
    const reset = () => { queueMicrotask(() => { setLocalValue(defaultValue ?? options[0]?.value ?? ''); setInvalid(''); }); };
    form?.addEventListener('reset', reset);
    return () => form?.removeEventListener('reset', reset);
  }, [defaultValue, options[0]?.value]); // eslint-disable-line react-hooks/exhaustive-deps
  const controlId = id || generated;
  if (filterContext) {
    const selected = Array.isArray(current) ? current : current ? [current] : [];
    return <>
      <MultiFilterSelect label={label || props['aria-label'] || 'Filter'} value={selected} options={options.filter(option => option.value !== '')} disabled={props.disabled}
        onChange={next => {
          const nextValue = props.name === 'groupBy' ? (next.at(-1) || '') : next;
          if (value === undefined) setLocalValue(nextValue);
          onChange?.({ target: { value: nextValue }, currentTarget: { value: nextValue } });
        }} />
      {props.name && <select name={props.name} multiple hidden value={selected} readOnly>{children}</select>}
    </>;
  }
  return <span className={`portal-select-wrap ${className}`} style={style ? { width:style.width, flex:style.flex, maxWidth:style.maxWidth } : undefined}>
    <SelectField controlRef={control} id={controlId} label={props['aria-label'] || label} labelledBy={props['aria-labelledby']}
      describedBy={[props['aria-describedby'],invalid ? `${controlId}-error` : ''].filter(Boolean).join(' ') || undefined}
      required={props.required} invalid={!!invalid || props['aria-invalid']} disabled={props.disabled} value={current} options={options}
      onChange={next => { native.current.value = String(next); native.current.dispatchEvent(new Event('change', {bubbles:true})); }} />
    <select {...props} ref={native} id={`${controlId}-native`} aria-label={undefined} aria-labelledby={undefined} aria-hidden="true" tabIndex={-1}
      value={current} style={{display:'none'}} onInvalid={event => { event.preventDefault(); setInvalid(event.currentTarget.validationMessage); control.current?.focus(); props.onInvalid?.(event); }}
      onChange={event => { if (value === undefined) setLocalValue(event.target.value); setInvalid(''); onChange?.(event); }}>{children}</select>
    {invalid && <span id={`${controlId}-error`} className="form-error" role="alert">{invalid}</span>}
  </span>;
}
