import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { EMPTY, Subject, timer } from 'rxjs';
import { catchError, switchMap, takeUntil } from 'rxjs/operators';

import { HmiService } from '../../_services/hmi.service';
import { LanguageService } from '../../_services/language.service';
import { AlarmBaseType, AlarmPriorityType, AlarmStatusType } from '../../_models/alarm';

/** Sent with each acknowledgement so the server log shows which ones came from this page. */
export const STATION_ALARMS_SOURCE = 'tablet-alarms';
/** Alarms of this priority need a second tap to acknowledge. */
export const CRITICAL_PRIORITY = 'highhigh';
/** How long the second tap stays armed. */
export const CONFIRM_TIMEOUT_MS = 5000;
const POLL_INTERVAL_MS = 2000;

export interface StationAlarm {
    name: string;
    type: string;
    priorityText: string;
    statusText: string;
    text: string;
    group: string;
    ontime: number;
    toack: boolean;
    critical: boolean;
    bkcolor: string;
    color: string;
}

/**
 * Large-type tablet page with one station's active alarms, newest first.
 * The station is a FUXA alarm group, chosen with ?station=<group>.
 * One tap acknowledges; a critical alarm needs a second tap within CONFIRM_TIMEOUT_MS.
 */
@Component({
    selector: 'app-alarm-station',
    templateUrl: './alarm-station.component.html',
    styleUrls: ['./alarm-station.component.scss']
})
export class AlarmStationComponent implements OnInit, OnDestroy {
    station: string = null;
    alarms: StationAlarm[] = [];
    confirmName: string = null;
    pending = new Set<string>();
    loaded = false;
    error = '';
    private confirmTimer: ReturnType<typeof setTimeout> = null;
    private destroy$ = new Subject<void>();

    constructor(
        private hmiService: HmiService,
        private languageService: LanguageService,
        private translateService: TranslateService,
        private route: ActivatedRoute
    ) {}

    ngOnInit() {
        this.station = this.route.snapshot?.queryParamMap?.get('station') || null;
        timer(0, POLL_INTERVAL_MS).pipe(
            takeUntil(this.destroy$),
            switchMap(() => this.hmiService.getAlarmsValues().pipe(
                catchError(() => {
                    this.error = this.translateService.instant('station-alarms.load-failed');
                    return EMPTY;
                })
            ))
        ).subscribe(list => this.updateAlarms(list));
    }

    ngOnDestroy() {
        this.cancelConfirm();
        this.destroy$.next();
        this.destroy$.complete();
    }

    updateAlarms(list: AlarmBaseType[]) {
        this.loaded = true;
        this.error = '';
        this.alarms = (list || [])
            .filter(alarm => this.isStationAlarm(alarm))
            .map(alarm => this.toStationAlarm(alarm))
            .sort((a, b) => b.ontime - a.ontime);
        if (this.confirmName && !this.alarms.some(alarm => alarm.name === this.confirmName && alarm.toack)) {
            this.cancelConfirm();
        }
    }

    onAck(alarm: StationAlarm, event?: Event) {
        event?.stopPropagation();
        if (!alarm.toack || this.pending.has(alarm.name)) {
            return;
        }
        if (alarm.critical && this.confirmName !== alarm.name) {
            this.cancelConfirm();
            this.confirmName = alarm.name;
            this.confirmTimer = setTimeout(() => this.cancelConfirm(), CONFIRM_TIMEOUT_MS);
            return;
        }
        this.cancelConfirm();
        this.pending.add(alarm.name);
        this.hmiService.setAlarmAck(alarm.name, STATION_ALARMS_SOURCE).subscribe({
            next: () => {
                this.pending.delete(alarm.name);
                alarm.toack = false;
            },
            error: () => {
                this.pending.delete(alarm.name);
                this.error = this.translateService.instant('station-alarms.ack-failed');
            }
        });
    }

    /** A tap anywhere else on the page disarms a pending critical confirmation. */
    onPageTap() {
        this.cancelConfirm();
    }

    cancelConfirm() {
        if (this.confirmTimer) {
            clearTimeout(this.confirmTimer);
            this.confirmTimer = null;
        }
        this.confirmName = null;
    }

    trackByName(index: number, alarm: StationAlarm) {
        return alarm.name;
    }

    private isStationAlarm(alarm: AlarmBaseType): boolean {
        if (!this.station) {
            return true;
        }
        return alarm.group === this.station || this.translate(alarm.group) === this.station;
    }

    private toStationAlarm(alarm: AlarmBaseType): StationAlarm {
        const value = (<any>alarm).value;
        let text = this.translate(alarm.text) ?? '';
        if (text && value !== undefined && value !== null) {
            text = text.split('%d').join(String(value));
        }
        return {
            name: alarm.name,
            type: alarm.type,
            priorityText: this.translateService.instant(AlarmPriorityType[alarm.type] || alarm.type),
            statusText: AlarmStatusType[alarm.status] ? this.translateService.instant(AlarmStatusType[alarm.status]) : '',
            text,
            group: this.translate(alarm.group) ?? alarm.group,
            ontime: Number(alarm.ontime) || 0,
            toack: !!alarm.toack,
            critical: alarm.type === CRITICAL_PRIORITY,
            bkcolor: alarm.bkcolor,
            color: alarm.color
        };
    }

    private translate(text: string): string {
        return text ? (this.languageService.getTranslation(text) ?? text) : text;
    }
}
