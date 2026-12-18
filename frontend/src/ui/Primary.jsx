
export function Primary({children,onClick,disabled=false,secondary=false,type='button'}){return <button type={type} className={'primary-btn '+(secondary?'secondary':'')} disabled={disabled} onClick={onClick}>{children}</button>}
