'use client';

import React, { useState, useEffect, useRef } from 'react';
import { AudioDevice } from '../types/AudioDevice';
import AudioDeviceList from './AudioDeviceList';
import {Box, Alert, Accordion, AccordionSummary, AccordionDetails, Button, Typography} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { useTranslation } from 'react-i18next';
import LoadingComponent from './LoadingComponent';
import { LoadFailure, LoadProgress, loadDevices } from '../services/AudioDeviceFetchService';
import { loadErrorText } from '../utils/loadText';

const AudioDeviceListComponent: React.FC = () => {
    const [audioDevices, setAudioDevices] = useState<AudioDevice[]>([]);
    // Set while a load runs; shown instead of the failure of the previous load.
    const [progress, setProgress] = useState<LoadProgress | null>(null);
    const [failure, setFailure] = useState<LoadFailure | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [expandedKey, setExpandedKey] = useState<string | false>(false);
    const [pendingExpandKey, setPendingExpandKey] = useState<string | null>(null);
    const loadController = useRef<AbortController | null>(null);
    const { t: translate } = useTranslation();

    // Starts a load and aborts the previous one; resolves with the devices, or null on failure or abort.
    const load = React.useCallback(async (query: string): Promise<AudioDevice[] | null> => {
        loadController.current?.abort();
        const controller = new AbortController();
        loadController.current = controller;

        const result = await loadDevices(query, p => {
            if (!controller.signal.aborted) setProgress(p);
        }, controller.signal);
        if (controller.signal.aborted || result.kind === 'aborted') return null;

        setProgress(null);
        if (result.kind === 'failed') {
            console.error('Device load failed:', result.failure);
            setAudioDevices([]);
            setFailure(result.failure);
            return null;
        }
        setFailure(null);
        setAudioDevices(result.value);
        return result.value;
    }, []);

    // First load with the saved query; loads after that start from search, Retry and refresh.
    useEffect(() => {
        const animationFrameId = window.requestAnimationFrame(() => {
            const savedQuery = localStorage.getItem('appliedSearchQuery') ?? '';
            setSearchQuery(savedQuery);
            void load(savedQuery);
        });

        return () => {
            window.cancelAnimationFrame(animationFrameId);
            loadController.current?.abort();
        };
    }, [load]);

    const refetchDevices = React.useCallback(async () => {
        const devices = await load(searchQuery);
        if (!devices) return;

        if (expandedKey && !devices.some(d => d.key === expandedKey)) {
            setExpandedKey(false);
        }

        // If re-expand requested (after refresh), expand it only if it still exists.
        if (pendingExpandKey) {
            setExpandedKey(devices.some(d => d.key === pendingExpandKey) ? pendingExpandKey : false);
            setPendingExpandKey(null);
        }
    }, [load, searchQuery, expandedKey, pendingExpandKey]);

    const requestExpandAfterRefresh = React.useCallback(async (deviceKey: string) => {
        setPendingExpandKey(deviceKey);
        await refetchDevices();
    }, [refetchDevices]);

    const handleSearch = (query: string) => {
        setSearchQuery(query);
        void load(query);
    };
    const failureText = failure && loadErrorText(failure);

    return (
        <Box sx={{
            display: 'flex',
            flexDirection: 'column',
            maxWidth: '100%',
            gap: 1, paddingTop: 1
        }}>
            <Box>
                <Accordion
                    sx={{
                        fontSize: '0.8rem',
                        padding: 0,
                        boxShadow: 'none',
                        border: 'none',
                        '&:before': {display: 'none'}
                    }}
                >
                    <AccordionSummary
                        expandIcon={<ExpandMoreIcon />}
                        sx={{
                            paddingLeft: 1,
                            '.MuiAccordionSummary-content': {
                                margin: '0.3rem 0'
                            },
                            '& .MuiAccordionSummary-expandIconWrapper': {
                                order: -1,
                            }
                        }}
                    >
                        <Typography sx={{ fontSize: 'inherit' }}>
                            About a list of collected audio devices
                        </Typography>
                    </AccordionSummary>
                    <AccordionDetails
                        sx={{
                            fontSize: 'inherit',
                            paddingTop: '0.3rem',
                            paddingBottom: '0.3rem',
                            paddingLeft: 1.3
                        }}
                    >
                        <Typography sx={{ fontSize: 'inherit' }}>
                            This repository shows a list of audio devices that were collected on connected hosts.<br />
                            The application is built using React (Next.js + TypeScript).<br />
                            The server part is implemented as ASP.Net Core Web API with MongoDB as a database.<br />
                            NOTE: Initializing could delay due to the infrastructure starting process.
                        </Typography>
                    </AccordionDetails>
                </Accordion>
                {progress ? (
                    <LoadingComponent progress={progress} />
                ) : failureText ? (
                    <Alert
                        severity="error"
                        sx={{ mt: 1 }}
                        action={
                            <Button color="inherit" size="small" onClick={() => void load(searchQuery)}>
                                {translate('loadRetry')}
                            </Button>
                        }
                    >
                        {translate(failureText.key, failureText.params)}
                    </Alert>
                ) : (
                    <AudioDeviceList
                        audioDevices={audioDevices}
                        onSearch={handleSearch}
                        onRefreshListRequested={refetchDevices}
                        expandedKey={expandedKey}
                        onExpandRequested={setExpandedKey}
                        onReExpandRequested={requestExpandAfterRefresh}
                    />
                )}
            </Box>
        </Box>
    );
};

export default AudioDeviceListComponent;
