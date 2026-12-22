import PageHeader from '../ui/PageHeader';

export default function RegistrarPageHeader({ eyebrow = 'Registrar workspace', ...rest }) {
  return <PageHeader eyebrow={eyebrow} {...rest} />;
}
