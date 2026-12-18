import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import { RecipeService } from '../_services/recipe.service';
import { Recipe, RecipeEntry } from '../_models/recipe';
import { RecipeProgressComponent } from '../recipes/recipe-progress/recipe-progress.component';

/** Sent with each download so the server log shows which downloads came from this page. */
export const CHANGEOVER_SOURCE = 'changeover-page';

interface RecipeItem {
    id: string;
    data: Recipe;
}

/**
 * Touch page for line tablets: pick the recipe type (or pin it with ?type=<id>),
 * pick the product variant, check the values it will send, download and follow
 * progress in the existing recipe progress dialog, which also offers Cancel.
 */
@Component({
    selector: 'app-changeover',
    templateUrl: './changeover.component.html',
    styleUrls: ['./changeover.component.scss']
})
export class ChangeoverComponent implements OnInit, OnDestroy {
    types: RecipeItem[] = [];
    variants: RecipeItem[] = [];
    selectedTypeId: string = null;
    selectedVariant: RecipeItem = null;
    pinnedTypeId: string = null;
    loading = false;
    running = false;
    error = '';
    private subscription = new Subscription();

    constructor(
        private recipeService: RecipeService,
        private dialog: MatDialog,
        private route: ActivatedRoute,
        private translateService: TranslateService
    ) {}

    ngOnInit() {
        this.pinnedTypeId = this.route.snapshot?.queryParamMap?.get('type') || null;
        this.loadTypes();
    }

    ngOnDestroy() {
        this.subscription.unsubscribe();
    }

    get entries(): RecipeEntry[] {
        return this.selectedVariant?.data?.entries || [];
    }

    get selectedType(): RecipeItem {
        return this.types.find(t => t.id === this.selectedTypeId) || null;
    }

    /** The type picker is shown only when the tablet isn't pinned to one type and there is a choice. */
    get showTypePicker(): boolean {
        return !this.pinnedTypeId && this.types.length > 1;
    }

    loadTypes() {
        this.loading = true;
        this.error = '';
        this.subscription.add(this.recipeService.getRecipeTypes().subscribe({
            next: result => {
                this.types = result?.recipes || [];
                this.loading = false;
                const pinned = this.pinnedTypeId && this.types.some(t => t.id === this.pinnedTypeId) ? this.pinnedTypeId : null;
                const typeId = pinned || (this.types.length === 1 ? this.types[0].id : null);
                if (typeId) {
                    this.selectType(typeId);
                } else if (this.pinnedTypeId) {
                    this.error = this.translateService.instant('changeover.type-not-found');
                }
            },
            error: () => {
                this.loading = false;
                this.error = this.translateService.instant('changeover.load-failed');
            }
        }));
    }

    selectType(typeId: string) {
        if (this.running) {
            return;
        }
        this.selectedTypeId = typeId;
        this.selectedVariant = null;
        this.variants = [];
        this.loading = true;
        this.error = '';
        this.subscription.add(this.recipeService.getRecipeInstances(typeId).subscribe({
            next: result => {
                if (this.selectedTypeId !== typeId) {
                    return;
                }
                this.variants = result?.recipes || [];
                this.loading = false;
            },
            error: () => {
                if (this.selectedTypeId !== typeId) {
                    return;
                }
                this.loading = false;
                this.error = this.translateService.instant('changeover.load-failed');
            }
        }));
    }

    selectVariant(variant: RecipeItem) {
        if (this.running) {
            return;
        }
        this.selectedVariant = variant;
        this.error = '';
    }

    onBackToVariants() {
        if (!this.running) {
            this.selectedVariant = null;
        }
    }

    onBackToTypes() {
        if (!this.running && this.showTypePicker) {
            this.selectedTypeId = null;
            this.selectedVariant = null;
            this.variants = [];
        }
    }

    onDownload() {
        const variant = this.selectedVariant;
        if (!variant || this.running || !this.entries.length) {
            return;
        }
        this.running = true;
        this.error = '';
        const dialogRef = this.dialog.open(RecipeProgressComponent, {
            width: '90vw',
            maxWidth: '720px',
            disableClose: true,
            panelClass: 'changeover-progress-dialog',
            data: {
                recipeId: variant.id,
                recipeName: variant.data?.name || variant.id,
                mode: 'download',
                totalEntries: this.entries.length
            }
        });
        dialogRef.afterClosed().subscribe(() => {
            this.running = false;
        });
        this.recipeService.downloadRecipe(variant.id, CHANGEOVER_SOURCE).subscribe({
            error: err => {
                dialogRef.close();
                this.running = false;
                this.error = err?.error?.error || this.translateService.instant('changeover.download-failed');
            }
        });
    }

    formatValue(entry: RecipeEntry): string {
        if (entry.value === null || entry.value === undefined || entry.value === '') {
            return '-';
        }
        return String(entry.value);
    }
}
