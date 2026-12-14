import React, { useEffect, useState } from 'react';
import { Box, LinearProgress, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { LoadProgress } from '../services/AudioDeviceFetchService';
import { loadStageTextKey } from '../utils/loadText';
import { formatElapsed } from '../utils/formatDate';

interface LoadingComponentProps {
    progress: LoadProgress;
}

const LoadingComponent: React.FC<LoadingComponentProps> = ({ progress }) => {
    const { t } = useTranslation();
    const [now, setNow] = useState(progress.startedAt);

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5, mt: 1 }}>
            <LinearProgress sx={{ width: '200px' }} />
            <Typography variant="body2">{t(loadStageTextKey(progress.stage))}</Typography>
            {progress.stage !== 'loading' && (
                <Typography variant="body2" color="text.secondary">
                    {t('loadElapsed', { elapsed: formatElapsed(Math.max(0, now - progress.startedAt)) })}
                </Typography>
            )}
            {progress.slow && <Typography variant="body2" color="warning.main">{t('loadSlow')}</Typography>}
        </Box>
    );
};

export default LoadingComponent;
